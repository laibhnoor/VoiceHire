import asyncio
import logging
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.agents.runtime import get_graph
from app.core.config import get_settings
from app.core.errors import AppError, TTSError
from app.database.session import get_db
from app.models import Candidate, Evaluation, Interview, Message, Report
from app.models.entities import new_id
from app.schemas.interview import (
    TranscribeResponse,
    EvaluationOutApi, DocumentOut, InterviewCreate, InterviewDetail, InterviewSummary, MessageOut, Progress,
    ReportOutApi, ScoreOut, StartResponse, TurnResponse,
)
from app.services.document_service import extract_text
from app.services.progress_service import weak_topics
from app.services.stt_service import get_stt
from app.services.tts_service import get_tts

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/interviews", tags=["interviews"])

ALLOWED_AUDIO = {".webm": ".webm", ".ogg": ".ogg", ".mp4": ".mp4", ".m4a": ".m4a", ".wav": ".wav", ".mp3": ".mp3"}
CT_TO_SUFFIX = {
    "audio/webm": ".webm", "video/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".mp4", "audio/x-m4a": ".m4a",
    "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/mpeg": ".mp3", "video/mp4": ".mp4",
}
_inflight: set[str] = set()  # interviews with a turn currently being processed (this process)


# ---- helpers -----------------------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _cfg(it: Interview) -> dict:
    return it.config


def _get(db: Session, interview_id: str) -> Interview:
    it = db.scalar(
        select(Interview)
        .where(Interview.id == interview_id)
        .options(selectinload(Interview.messages), selectinload(Interview.evaluations), selectinload(Interview.candidate))
    )
    if not it:
        raise AppError("Interview not found.", 404, "not_found")
    return it


def _elapsed(it: Interview) -> float:
    if not it.started_at:
        return 0.0
    end = it.ended_at or _now()
    return round((end - it.started_at).total_seconds() / 60, 2)


def _msg_out(m: Message) -> MessageOut:
    return MessageOut(
        id=m.id, seq=m.seq, role=m.role, text=m.text, created_at=m.created_at,
        audio_url=f"/api/interviews/{m.interview_id}/messages/{m.id}/audio" if m.role == "interviewer" else None,
    )


def _progress(it: Interview) -> Progress:
    return Progress(
        answered=len(it.evaluations), planned_questions=it.planned_questions,
        elapsed_minutes=_elapsed(it), duration_minutes=_cfg(it)["duration_minutes"],
    )


def _summary(it: Interview) -> dict:
    c = _cfg(it)
    return dict(
        id=it.id, candidate_name=it.candidate.name, role=c["role"], level=c["level"],
        interview_type=c["interview_type"], duration_minutes=c["duration_minutes"], status=it.status,
        overall_score=it.overall_score, answered=len(it.evaluations), created_at=it.created_at, ended_at=it.ended_at,
        actual_minutes=_elapsed(it) if it.started_at and it.ended_at else None,
    )


def _detail(it: Interview) -> InterviewDetail:
    msgs = [_msg_out(m) for m in it.messages]
    cur = None
    if it.status == "in_progress":
        cur = next((m for m in reversed(msgs) if m.role == "interviewer"), None)
    return InterviewDetail(
        **_summary(it), skills=_cfg(it).get("skills", []), tailored=bool(_cfg(it).get("job_description")), difficulty=it.difficulty, turn_seq=it.turn_seq,
        progress=_progress(it), messages=msgs, current_question=cur,
    )


def _audio_path(interview_id: str, message_id: str) -> Path:
    return get_settings().storage_path / "audio" / interview_id / f"{message_id}.mp3"


_tts_tasks: dict[str, "asyncio.Task[str | None]"] = {}  # message id -> in-flight synthesis (shared by all waiters)


async def _do_tts(interview_id: str, message_id: str, text: str) -> str | None:
    path = _audio_path(interview_id, message_id)
    if path.exists():
        return None
    try:
        data = await get_tts().synthesize(text)
    except TTSError as exc:
        return str(exc)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(path)
    return None


def _kick_tts(m: Message) -> "asyncio.Task[str | None] | None":
    """Start synthesizing an interviewer message in the background (no-op if cached or already running)."""
    if _audio_path(m.interview_id, m.id).exists():
        return None
    task = _tts_tasks.get(m.id)
    if task is not None and (task.done() or task.get_loop() is not asyncio.get_running_loop()):
        task = None  # stale (finished, or created under a different event loop)
    if task is None:
        task = asyncio.create_task(_do_tts(m.interview_id, m.id, m.text))
        _tts_tasks[m.id] = task
        task.add_done_callback(lambda _t, mid=m.id: _tts_tasks.pop(mid, None))
    return task


async def _synthesize(m: Message) -> str | None:
    """Wait for (or start) synthesis. Returns an error string on failure."""
    task = _kick_tts(m)
    return await asyncio.shield(task) if task else None


def _profile(it: Interview) -> dict:
    c = _cfg(it)
    return {
        "name": it.candidate.name, "role": c["role"], "level": c["level"],
        "interview_type": c["interview_type"], "duration_minutes": c["duration_minutes"], "skills": c.get("skills", []),
        "job_description": c.get("job_description", ""),
    }


def _vocab_prompt(it: Interview) -> str:
    """Bias speech recognition toward the interview's technical vocabulary."""
    c = _cfg(it)
    terms = ", ".join([c["role"], *c.get("skills", [])])
    return f"A technical job interview about {terms}. Terms such as tuple, list, dictionary, API, SQL, overfitting."


def _thread(interview_id: str) -> dict:
    return {"configurable": {"thread_id": interview_id}}


def _add_message(db: Session, it: Interview, role: str, text: str) -> Message:
    seq = (it.messages[-1].seq + 1) if it.messages else 1
    m = Message(id=new_id(), interview_id=it.id, seq=seq, role=role, text=text)
    db.add(m)
    it.messages.append(m)
    return m


def _persist_report(db: Session, it: Interview, report: dict, status: str) -> None:
    it.status = status
    it.ended_at = _now()
    it.overall_score = report.get("overall_score")
    db.add(Report(interview_id=it.id, content=report))


def _acquire(interview_id: str) -> None:
    if interview_id in _inflight:
        raise AppError("An answer for this interview is already being processed.", 409, "busy")
    _inflight.add(interview_id)


# ---- endpoints ---------------------------------------------------------------------------------

documents = APIRouter(prefix="/api/documents", tags=["documents"])


@documents.post("/extract", response_model=DocumentOut)
async def extract_document(file: UploadFile = File(...)):
    """Pull plain text out of an uploaded job description / resume so the candidate can review it."""
    data = await file.read(2 * 1024 * 1024 + 1)
    text, truncated = await run_in_threadpool(extract_text, data, file.filename or "")
    return DocumentOut(text=text, chars=len(text), truncated=truncated)


@router.post("", response_model=InterviewSummary, status_code=201)
def create_interview(body: InterviewCreate, db: Session = Depends(get_db)):
    cand = Candidate(name=body.candidate_name)
    it = Interview(
        candidate=cand,
        config={"role": body.role, "level": body.level, "interview_type": body.interview_type,
                "duration_minutes": body.duration_minutes, "skills": body.skills,
                "job_description": body.job_description},
    )
    db.add_all([cand, it])
    db.commit()
    return InterviewSummary(**_summary(it))


@router.get("", response_model=list[InterviewSummary])
def list_interviews(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Interview)
        .options(selectinload(Interview.evaluations), selectinload(Interview.candidate))
        .order_by(Interview.created_at.desc())
        .limit(200)
    ).all()
    return [InterviewSummary(**_summary(i)) for i in rows]


@router.get("/{interview_id}", response_model=InterviewDetail)
def get_interview(interview_id: str, db: Session = Depends(get_db)):
    return _detail(_get(db, interview_id))


@router.post("/{interview_id}/start", response_model=StartResponse)
async def start_interview(interview_id: str, db: Session = Depends(get_db)):
    it = _get(db, interview_id)
    if it.status == "in_progress":  # idempotent: reopening returns the current question
        m = next(m for m in reversed(it.messages) if m.role == "interviewer")
        _kick_tts(m)
        return StartResponse(interview=_detail(it), message=_msg_out(m))
    if it.status != "created":
        raise AppError("This interview has already finished.", 409, "already_finished")
    _acquire(interview_id)
    try:
        state = await run_in_threadpool(
            get_graph().invoke,
            {"phase": "start", "interview_id": it.id, "profile": _profile(it)},
            _thread(it.id),
        )
        it.status = "in_progress"
        it.started_at = _now()
        it.difficulty = state["difficulty"]
        it.planned_questions = state["max_questions"]
        m = _add_message(db, it, "interviewer", state["history"][-1]["text"])
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        _inflight.discard(interview_id)
    _kick_tts(m)
    return StartResponse(interview=_detail(it), message=_msg_out(m))


MAX_ANSWER_CHARS = 4000


async def _read_audio(audio: UploadFile) -> tuple[bytes, str]:
    s = get_settings()
    suffix = ALLOWED_AUDIO.get(Path(audio.filename or "").suffix.lower()) or CT_TO_SUFFIX.get(
        (audio.content_type or "").split(";")[0].strip().lower()
    )
    if not suffix:
        raise AppError("Unsupported audio format.", 415, "unsupported_audio")
    data = await audio.read(s.max_audio_bytes + 1)
    if len(data) > s.max_audio_bytes:
        raise AppError("Recording is too large.", 413, "audio_too_large")
    if len(data) < s.min_audio_bytes:
        raise AppError("The recording is empty or too short. Please record again.", 422, "empty_audio")
    return data, suffix


@router.post("/{interview_id}/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(interview_id: str, audio: UploadFile = File(...), db: Session = Depends(get_db)):
    """Speech-to-text only: no interview state changes. Lets the candidate review/edit the transcript first."""
    it = _get(db, interview_id)
    if it.status != "in_progress":
        raise AppError("This interview is not in progress.", 409, "not_in_progress")
    data, suffix = await _read_audio(audio)
    t0 = time.perf_counter()
    transcript = await run_in_threadpool(get_stt().transcribe, data, suffix, _vocab_prompt(it))
    log.info("transcribe timing: stt=%.1fs", time.perf_counter() - t0)
    return TranscribeResponse(transcript=transcript)


@router.post("/{interview_id}/audio", response_model=TurnResponse)
async def submit_audio(
    interview_id: str,
    audio: UploadFile | None = File(None),
    text: str | None = Form(None),
    turn: int | None = Form(None),
    db: Session = Depends(get_db),
):
    """Submit an answer: either `text` (a transcript already reviewed by the candidate) or raw `audio`."""
    it = _get(db, interview_id)
    if it.status != "in_progress":
        raise AppError("This interview is not in progress.", 409, "not_in_progress")
    if turn is not None and turn != it.turn_seq:
        raise AppError("This answer was already submitted or is out of date. Reload the interview.", 409, "stale_turn")

    data = suffix = confirmed = None
    if text is not None:
        confirmed = " ".join(text.split())
        if not confirmed:
            raise AppError("The answer is empty.", 422, "empty_answer")
        if len(confirmed) > MAX_ANSWER_CHARS:
            raise AppError(f"The answer is too long (max {MAX_ANSWER_CHARS} characters).", 413, "answer_too_long")
    elif audio is not None:
        data, suffix = await _read_audio(audio)
    else:
        raise AppError("Provide either an audio recording or answer text.", 422, "missing_answer")

    _acquire(interview_id)
    try:
        t0 = time.perf_counter()
        transcript = confirmed if confirmed is not None else await run_in_threadpool(
            get_stt().transcribe, data, suffix, _vocab_prompt(it)
        )
        t1 = time.perf_counter()
        new_turn = it.turn_seq + 1
        state = await run_in_threadpool(
            get_graph().invoke,
            {"phase": "turn", "turn": new_turn, "last_answer": transcript,
             "elapsed_minutes": _elapsed(it), "ended_early": False},
            _thread(it.id),
        )
        log.info("turn timing: stt=%.1fs agent=%.1fs", t1 - t0, time.perf_counter() - t1)
        q_msg = next((m for m in reversed(it.messages) if m.role == "interviewer"), None)
        cand_msg = _add_message(db, it, "candidate", transcript)
        ev = next(e for e in state["evaluations"] if e["turn"] == new_turn)
        it.evaluations.append(Evaluation(
            interview_id=it.id, question_message_id=q_msg.id if q_msg else "", answer_message_id=cand_msg.id,
            question=ev["question"], answer=ev["answer"], topic=ev["topic"], difficulty=ev["difficulty"],
            technical_accuracy=ev["technical_accuracy"], completeness=ev["completeness"],
            relevance=ev["relevance"], clarity=ev["clarity"], details=ev["details"],
        ))
        it.turn_seq = new_turn
        it.difficulty = state["difficulty"]
        interviewer_msg = closing_msg = None
        if state.get("finished"):
            closing_msg = _add_message(db, it, "interviewer", state["closing_statement"])
            _persist_report(db, it, state["report"], "completed")
        else:
            interviewer_msg = _add_message(db, it, "interviewer", f"{state.get('ack', '')} {state['next_question']}".strip())
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        _inflight.discard(interview_id)

    _kick_tts(interviewer_msg or closing_msg)
    return TurnResponse(
        transcript=transcript, candidate_message=_msg_out(cand_msg),
        interviewer_message=_msg_out(interviewer_msg) if interviewer_msg else None,
        closing_message=_msg_out(closing_msg) if closing_msg else None,
        finished=bool(state.get("finished")), progress=_progress(it),
    )


@router.post("/{interview_id}/end", response_model=TurnResponse)
async def end_interview(interview_id: str, db: Session = Depends(get_db)):
    it = _get(db, interview_id)
    if it.status == "created":
        raise AppError("The interview has not started.", 409, "not_started")
    if it.status != "in_progress":
        raise AppError("This interview has already finished.", 409, "already_finished")
    _acquire(interview_id)
    try:
        state = await run_in_threadpool(
            get_graph().invoke, {"phase": "finalize", "ended_early": True}, _thread(it.id)
        )
        closing = _add_message(db, it, "interviewer", state["closing_statement"])
        _persist_report(db, it, state["report"], "ended_early")
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        _inflight.discard(interview_id)
    _kick_tts(closing)
    return TurnResponse(
        transcript="", candidate_message=_msg_out(closing), interviewer_message=None,
        closing_message=_msg_out(closing), finished=True, progress=_progress(it),
    )


@router.get("/{interview_id}/messages/{message_id}/audio")
async def message_audio(interview_id: str, message_id: str, db: Session = Depends(get_db)):
    m = db.get(Message, message_id)
    if not m or m.interview_id != interview_id or m.role != "interviewer":
        raise AppError("Audio not found.", 404, "not_found")
    err = await _synthesize(m)  # lazily (re)generates if the first attempt failed
    if err:
        raise AppError(err, 502, "tts_error")
    return FileResponse(_audio_path(interview_id, message_id), media_type="audio/mpeg")


@router.get("/{interview_id}/report", response_model=ReportOutApi)
def get_report(interview_id: str, db: Session = Depends(get_db)):
    it = _get(db, interview_id)
    if not it.report:
        raise AppError("The report is not available until the interview has finished.", 409, "no_report")
    rc = it.report.content
    answers = []
    for e in it.evaluations:
        d = e.details
        answers.append(EvaluationOutApi(
            question=e.question, answer=e.answer, topic=e.topic, difficulty=e.difficulty,
            scores=ScoreOut(technical_accuracy=e.technical_accuracy, completeness=e.completeness,
                            relevance=e.relevance, clarity=e.clarity, overall=round(e.overall * 10, 1)),
            right=d.get("right", []), missing=d.get("missing", []), incorrect=d.get("incorrect", []),
            improved_answer=d.get("improved_answer", ""), how_to_improve=d.get("how_to_improve", ""),
        ))
    averages = None
    if it.evaluations:
        n = len(it.evaluations)
        avg = lambda f: round(sum(f(e) for e in it.evaluations) / n, 1)  # noqa: E731
        averages = ScoreOut(
            technical_accuracy=avg(lambda e: e.technical_accuracy), completeness=avg(lambda e: e.completeness),
            relevance=avg(lambda e: e.relevance), clarity=avg(lambda e: e.clarity),
            overall=round(sum(e.overall for e in it.evaluations) / n * 10, 1),
        )
    c = _cfg(it)
    return ReportOutApi(
        interview_id=it.id, candidate_name=it.candidate.name, role=c["role"], level=c["level"],
        interview_type=c["interview_type"], duration_minutes=c["duration_minutes"], date=it.started_at or it.created_at,
        actual_duration_minutes=_elapsed(it), status=it.status, finish_reason=rc.get("finish_reason", ""),
        overall_score=it.overall_score, averages=averages, summary=rc["summary"], strengths=rc["strengths"],
        weak_areas=rc["weak_areas"], incorrect_concepts=rc["incorrect_concepts"],
        learning_topics=rc["learning_topics"], recommendations=rc["recommendations"], answers=answers,
        weak_topics=weak_topics((e.topic, e.overall * 10, e.created_at) for e in it.evaluations),
    )
