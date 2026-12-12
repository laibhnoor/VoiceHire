import pytest
from fastapi.testclient import TestClient
from langgraph.checkpoint.memory import MemorySaver

from app.agents import runtime
from app.core.errors import TranscriptionError, TTSError
from app.main import app
from app.services import stt_service, tts_service
from tests.conftest import make_eval

CREATE = {"candidate_name": "Ada Lovelace", "role": "Python Developer", "level": "Intermediate",
          "interview_type": "Technical", "duration_minutes": 10, "skills": ["asyncio", "asyncio", " "]}
AUDIO = b"x" * 5000


class FakeSTT:
    def __init__(self):
        self.text = "A list is mutable and a tuple is immutable."
        self.error = None

    def transcribe(self, audio, suffix=".webm", prompt=None):
        if self.error:
            raise self.error
        return self.text


class FakeTTS:
    def __init__(self):
        self.fail = False

    async def synthesize(self, text):
        if self.fail:
            raise TTSError("tts down")
        return b"ID3fakemp3"


@pytest.fixture
def env(fake_llm, monkeypatch):
    stt, tts = FakeSTT(), FakeTTS()
    monkeypatch.setattr(stt_service, "_stt", stt)
    monkeypatch.setattr(tts_service, "_tts", tts)
    runtime.init_graph(MemorySaver())
    c = TestClient(app, raise_server_exceptions=False)
    return c, stt, tts, fake_llm


def mk(c, **over):
    r = c.post("/api/interviews", json={**CREATE, **over})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def audio(c, iid, data=AUDIO, name="a.webm", ctype="audio/webm", **form):
    return c.post(f"/api/interviews/{iid}/audio", files={"audio": (name, data, ctype)}, data=form)


def test_create_validation_and_persistence(env):
    c, *_ = env
    assert c.post("/api/interviews", json={**CREATE, "duration_minutes": 15}).status_code == 422
    assert c.post("/api/interviews", json={**CREATE, "candidate_name": "  "}).status_code == 422
    assert c.post("/api/interviews", json={**CREATE, "level": "Wizard"}).status_code == 422
    iid = mk(c)
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["status"] == "created" and d["candidate_name"] == "Ada Lovelace" and d["skills"] == ["asyncio"]
    assert any(i["id"] == iid for i in c.get("/api/interviews").json())
    assert c.get("/api/interviews/nope").status_code == 404


def test_start_returns_question_and_audio(env):
    c, *_ = env
    iid = mk(c)
    r = c.post(f"/api/interviews/{iid}/start")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["interview"]["status"] == "in_progress" and "Question number 1" in body["message"]["text"]
    a = c.get(body["message"]["audio_url"])
    assert a.status_code == 200 and a.headers["content-type"] == "audio/mpeg" and a.content.startswith(b"ID3")
    # idempotent restart returns the same question
    assert c.post(f"/api/interviews/{iid}/start").json()["message"]["id"] == body["message"]["id"]


def test_full_interview_flow_and_report(env):
    c, stt, tts, llm = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    finished = False
    for turn in range(10):
        r = audio(c, iid, turn=str(turn))
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["transcript"] == stt.text
        if b["finished"]:
            assert b["closing_message"]["text"] == "Thanks, goodbye."
            finished = True
            break
    assert finished
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["status"] == "completed" and d["overall_score"] > 0 and d["progress"]["answered"] == 4
    roles = [m["role"] for m in d["messages"]]
    assert roles.count("candidate") == 4
    rep = c.get(f"/api/interviews/{iid}/report").json()
    assert len(rep["answers"]) == 4 and rep["averages"]["technical_accuracy"] == 8
    assert rep["answers"][0]["improved_answer"] == "better" and rep["overall_score"] == d["overall_score"]
    assert audio(c, iid).status_code == 409  # finished


def test_adaptive_followup_uses_answer(env):
    c, stt, tts, llm = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    llm.eval_queue = [make_eval(6, 5, 8, 7, action="follow_up")]
    stt.text = "Overfitting is when a model learns training data too well."
    assert audio(c, iid).status_code == 200
    assert "Overfitting is when a model learns" in llm.calls[-1][1]


def test_audio_validation(env):
    c, stt, *_ = env
    iid = mk(c)
    assert audio(c, iid).status_code == 409  # not started
    c.post(f"/api/interviews/{iid}/start")
    assert audio(c, iid, data=b"x" * 10).json()["error"]["code"] == "empty_audio"
    assert audio(c, iid, name="a.exe", ctype="application/octet-stream").status_code == 415
    assert audio(c, iid, data=b"x" * (16 * 1024 * 1024)).status_code == 413
    assert c.post(f"/api/interviews/{iid}/audio").status_code == 422  # missing file


def test_transcription_failure_leaves_state_untouched(env):
    c, stt, *_ = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    stt.error = TranscriptionError("No speech was detected.", 422, "no_speech")
    r = audio(c, iid)
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_speech"
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["progress"]["answered"] == 0 and d["turn_seq"] == 0
    stt.error = None
    assert audio(c, iid).status_code == 200  # safe retry


def test_llm_failure_is_clean_and_retryable(env):
    from app.schemas.agent import EvaluationOut

    c, stt, tts, llm = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    llm.fail_next[EvaluationOut] = 1
    r = audio(c, iid)
    assert r.status_code == 502 and r.json()["error"]["code"] == "llm_error"
    assert c.get(f"/api/interviews/{iid}").json()["progress"]["answered"] == 0
    assert audio(c, iid).status_code == 200
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["progress"]["answered"] == 1 and d["turn_seq"] == 1


def test_duplicate_submission_rejected(env):
    c, *_ = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    assert audio(c, iid, turn="0").status_code == 200
    r = audio(c, iid, turn="0")  # same turn again
    assert r.status_code == 409 and r.json()["error"]["code"] == "stale_turn"
    from app.api import interviews

    interviews._inflight.add(iid)
    try:
        assert audio(c, iid).json()["error"]["code"] == "busy"
    finally:
        interviews._inflight.discard(iid)


def test_tts_failure_does_not_block_and_replay_retries(env):
    c, stt, tts, llm = env
    tts.fail = True
    iid = mk(c)
    body = c.post(f"/api/interviews/{iid}/start").json()
    assert body["message"]["text"] and "tts_error" not in body  # text is delivered regardless of speech
    r = c.get(body["message"]["audio_url"])
    assert r.status_code == 502 and r.json()["error"]["code"] == "tts_error"
    tts.fail = False
    assert c.get(body["message"]["audio_url"]).status_code == 200  # retry succeeds


def test_transcribe_endpoint_is_stateless(env):
    c, stt, *_ = env
    iid = mk(c)
    assert c.post(f"/api/interviews/{iid}/transcribe", files={"audio": ("a.webm", AUDIO, "audio/webm")}).status_code == 409
    c.post(f"/api/interviews/{iid}/start")
    r = c.post(f"/api/interviews/{iid}/transcribe", files={"audio": ("a.webm", AUDIO, "audio/webm")})
    assert r.status_code == 200 and r.json()["transcript"] == stt.text
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["turn_seq"] == 0 and d["progress"]["answered"] == 0  # nothing was recorded
    stt.error = TranscriptionError("No speech was detected.", 422, "no_speech")
    assert c.post(f"/api/interviews/{iid}/transcribe", files={"audio": ("a.webm", AUDIO, "audio/webm")}).json()["error"]["code"] == "no_speech"
    assert c.post(f"/api/interviews/{iid}/transcribe", files={"audio": ("a.exe", AUDIO, "application/octet-stream")}).status_code == 415


def test_submit_confirmed_text_skips_stt(env):
    c, stt, tts, llm = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    stt.error = TranscriptionError("STT must not be called", 500, "boom")  # proves text path never transcribes
    r = c.post(f"/api/interviews/{iid}/audio", data={"text": "  A tuple   is immutable. ", "turn": "0"})
    assert r.status_code == 200, r.text
    assert r.json()["transcript"] == "A tuple is immutable."
    msgs = c.get(f"/api/interviews/{iid}").json()["messages"]
    assert [m["text"] for m in msgs if m["role"] == "candidate"] == ["A tuple is immutable."]


def test_submit_text_validation(env):
    c, *_ = env
    iid = mk(c)
    c.post(f"/api/interviews/{iid}/start")
    code = lambda **kw: c.post(f"/api/interviews/{iid}/audio", **kw).json()["error"]["code"]  # noqa: E731
    assert code(data={"text": "   "}) == "empty_answer"
    assert code(data={"text": "x" * 4001}) == "answer_too_long"
    assert code() == "missing_answer"


def test_end_early_and_report(env):
    c, *_ = env
    iid = mk(c)
    assert c.post(f"/api/interviews/{iid}/end").status_code == 409  # not started
    c.post(f"/api/interviews/{iid}/start")
    assert c.get(f"/api/interviews/{iid}/report").status_code == 409
    audio(c, iid)
    r = c.post(f"/api/interviews/{iid}/end")
    assert r.status_code == 200 and r.json()["finished"]
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["status"] == "ended_early" and d["overall_score"] is not None
    assert c.get(f"/api/interviews/{iid}/report").status_code == 200
    assert c.post(f"/api/interviews/{iid}/end").status_code == 409


def test_health(env):
    c, *_ = env
    h = c.get("/api/health").json()
    assert h["database"] is True and "llm_configured" in h


def _pdf_with_text(text: str) -> bytes:
    """Smallest valid single-page PDF containing `text` (so extraction is tested on a real PDF)."""
    stream = f"BT /F1 12 Tf 50 700 Td ({text}) Tj ET".encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    return bytes(out)


def test_create_with_job_description_marks_tailored(env):
    c, *_ = env
    jd = "Senior backend engineer: Kafka, PostgreSQL, Kubernetes."
    iid = mk(c, job_description=f"  {jd}  ")
    d = c.get(f"/api/interviews/{iid}").json()
    assert d["tailored"] is True
    c.post(f"/api/interviews/{iid}/start")
    plan_prompt = next(u for n, u in env[3].calls if n == "PlanOut")
    assert jd in plan_prompt  # the stored JD actually reaches the agent
    assert c.get(f"/api/interviews/{mk(c)}").json()["tailored"] is False
    assert c.post("/api/interviews", json={**CREATE, "job_description": "x" * 6001}).status_code == 422


def test_document_extract_text_and_markdown(env):
    c, *_ = env
    body = "Backend engineer\n\nRequirements: Python, FastAPI, PostgreSQL."
    for name in ("jd.txt", "jd.md"):
        r = c.post("/api/documents/extract", files={"file": (name, body.encode(), "text/plain")})
        assert r.status_code == 200 and "FastAPI" in r.json()["text"] and r.json()["truncated"] is False
    big = c.post("/api/documents/extract", files={"file": ("long.txt", ("word " * 3000).encode(), "text/plain")}).json()
    assert big["chars"] == 6000 and big["truncated"] is True


def test_document_extract_real_pdf(env):
    c, *_ = env
    r = c.post("/api/documents/extract", files={"file": ("cv.pdf", _pdf_with_text("Senior Python engineer with FastAPI and Kafka experience"), "application/pdf")})
    assert r.status_code == 200, r.text
    assert "FastAPI" in r.json()["text"]


def test_document_extract_errors(env):
    c, *_ = env
    post = lambda name, data: c.post("/api/documents/extract", files={"file": (name, data, "application/octet-stream")})  # noqa: E731
    assert post("a.exe", b"hello world hello world").status_code == 415
    assert post("a.txt", b"").json()["error"]["code"] == "empty_document"
    assert post("a.txt", b"hi").json()["error"]["code"] == "no_text_in_document"
    assert post("a.txt", b"x" * (2 * 1024 * 1024 + 5)).status_code == 413
    assert post("a.pdf", b"this is not really a pdf at all").json()["error"]["code"] == "unreadable_document"
    assert post("blank.pdf", _pdf_with_text("")).json()["error"]["code"] == "no_text_in_document"
