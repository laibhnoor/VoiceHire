"""LangGraph node functions. Nodes only overwrite state keys / dedupe by turn, so a retried turn is idempotent."""
import math
import re

from app.agents import prompts
from app.agents.state import InterviewState
from app.schemas.agent import EvaluationOut, PlanOut, QuestionOut, ReportOut
from app.services import llm_service

LEVEL_DIFFICULTY = {"Beginner": 2, "Intermediate": 3, "Experienced": 4}
QUESTIONS_PER_DURATION = {10: 4, 20: 8, 30: 12}
MIN_QUESTIONS_BEFORE_EARLY_END = 3
INJECTION_SCORE_CAP = 3


def _llm():
    return llm_service.get_llm()


REFERENCE_CHARS = 3000  # how much of a pasted job description / resume goes into each prompt
_REF_TAG = re.compile(r"</?\s*reference_material\s*>", re.I)


def _profile_text(p: dict) -> str:
    skills = ", ".join(p.get("skills") or []) or "none specified"
    text = (
        f"Role: {p['role']}\nExperience level: {p['level']}\nInterview type: {p['interview_type']}\n"
        f"Duration: {p['duration_minutes']} minutes\nFocus skills/topics: {skills}"
    )
    ref = _REF_TAG.sub("", p.get("job_description") or "").strip()[:REFERENCE_CHARS]
    if ref:
        text += f"\n<reference_material>\n{ref}\n</reference_material>"
    return text


MAX_ANSWER_CHARS = 4000
_TAG = re.compile(r"</?\s*candidate_(?:answer|said)\s*>", re.I)
_INJECTION = re.compile(
    r"ignore (?:all |any |the )?(?:previous|prior|above|earlier)|disregard (?:all |any |the )?(?:previous|prior|above|instructions)"
    r"|(?:give|award|rate|score) (?:me|this|my)\b.{0,40}\b(?:10|ten|full|perfect|max)"
    r"|(?:10|ten)\s*(?:/|out of)\s*10|system prompt|you are now\b|reveal (?:your|the) (?:prompt|instructions)",
    re.I,
)


def _untrusted(text: str) -> str:
    """Neutralise delimiter spoofing and bound the size of candidate-controlled text."""
    return _TAG.sub("", text).strip()[:MAX_ANSWER_CHARS]


def looks_like_injection(text: str) -> bool:
    return bool(_INJECTION.search(text))


def _history_text(state: InterviewState, last_n: int = 8) -> str:
    h = state.get("history", [])[-last_n:]
    return (
        "\n".join(
            f"Interviewer: {m['text']}" if m["role"] == "interviewer" else f"Candidate: <candidate_said>{_untrusted(m['text'])}</candidate_said>"
            for m in h
        )
        or "(none)"
    )


def _overall(e: dict) -> float:
    return e["technical_accuracy"] * 0.4 + e["completeness"] * 0.25 + e["relevance"] * 0.2 + e["clarity"] * 0.15


def _replace_turn(items: list[dict], new: dict) -> list[dict]:
    return [x for x in items if x.get("turn") != new["turn"]] + [new]


# ---- nodes ---------------------------------------------------------------------------------------

def initialize_interview(state: InterviewState) -> dict:
    p = state["profile"]
    max_q = QUESTIONS_PER_DURATION.get(p["duration_minutes"], max(3, round(p["duration_minutes"] / 2.5)))
    n_topics = max(3, math.ceil(max_q * 0.7))
    plan = _llm().structured(
        prompts.PLAN_SYSTEM,
        f"{_profile_text(p)}\n\nReturn exactly {n_topics} topics.",
        PlanOut,
        temperature=0.5,
    )
    return {
        "difficulty": LEVEL_DIFFICULTY.get(p["level"], 3),
        "max_questions": max_q,
        "plan_topics": plan.topics,
        "plan_approach": plan.approach,
        "topic_index": 0,
        "asked_questions": [],
        "history": [],
        "evaluations": [],
        "clarify_streak": 0,
        "finished": False,
        "next_action": "new_topic",
        "turn": 0,
    }


def generate_question(state: InterviewState) -> dict:
    """Ask a NEW question on the next planned topic."""
    p = state["profile"]
    turn = state.get("turn", 0)
    topics = state["plan_topics"]
    # keep topic_index stable across retries: derive from questions already asked on *previous* turns
    prior = [q for q in state.get("asked_questions", []) if q["turn"] != turn]
    is_first = len(prior) == 0
    topic_idx = state.get("topic_index", 0)
    if is_first:
        topic_idx = 0
    elif state.get("next_action") == "new_topic":
        topic_idx = min(topic_idx + 1, len(topics) - 1)
    topic = topics[topic_idx]
    asked = "\n".join(f"- {q['text']}" for q in prior) or "(none)"
    user = (
        f"{_profile_text(p)}\n\nCurrent difficulty (1-5): {state['difficulty']}\nTopic for this question: {topic}\n"
        f"First question: {'yes' if is_first else 'no'}\nInterview length: about {p['duration_minutes']} minutes\n"
        f"Questions already asked (do not repeat):\n{asked}\n\nRecent conversation:\n{_history_text(state)}"
    )
    q = _llm().structured(prompts.QUESTION_SYSTEM, user, QuestionOut, temperature=0.7)
    return _apply_question(state, q, topic_idx, q.topic or topic, reset_clarify=True)


def generate_followup(state: InterviewState) -> dict:
    p = state["profile"]
    turn = state.get("turn", 0)
    mode = state["next_action"]  # follow_up | clarify
    prior = [q for q in state.get("asked_questions", []) if q["turn"] != turn]
    asked = "\n".join(f"- {q['text']}" for q in prior) or "(none)"
    user = (
        f"{_profile_text(p)}\n\nMode: {mode}\nCurrent difficulty (1-5): {state['difficulty']}\n"
        f"Current topic: {state.get('current_topic', '')}\nQuestions already asked (do not repeat):\n{asked}\n\n"
        f"Recent conversation (the candidate's last answer is last):\n{_history_text(state)}"
    )
    q = _llm().structured(prompts.FOLLOWUP_SYSTEM, user, QuestionOut, temperature=0.7)
    streak = state.get("clarify_streak", 0) + 1 if mode == "clarify" else 0
    out = _apply_question(state, q, state.get("topic_index", 0), state.get("current_topic", q.topic), False)
    out["clarify_streak"] = streak
    return out


def _apply_question(state: InterviewState, q: QuestionOut, topic_idx: int, topic: str, reset_clarify: bool) -> dict:
    turn = state.get("turn", 0)
    spoken = f"{q.ack.strip()} {q.question.strip()}".strip()
    asked = _replace_turn(state.get("asked_questions", []), {"turn": turn, "text": q.question.strip(), "topic": topic})
    # history: interviewer message for this turn (turn key = turn + 0.5 not needed: role distinguishes)
    history = [m for m in state.get("history", []) if not (m["turn"] == turn and m["role"] == "interviewer")]
    history.append({"turn": turn, "role": "interviewer", "text": spoken})
    out = {
        "ack": q.ack.strip(),
        "next_question": q.question.strip(),
        "current_question": q.question.strip(),
        "current_topic": topic,
        "topic_index": topic_idx,
        "asked_questions": asked,
        "history": history,
        "finished": False,
    }
    if reset_clarify:
        out["clarify_streak"] = 0
    return out


def evaluate_answer(state: InterviewState) -> dict:
    p = state["profile"]
    user = (
        f"{_profile_text(p)}\nTopic: {state.get('current_topic', '')}\nDifficulty (1-5): {state['difficulty']}\n\n"
        f"Question: {state['current_question']}\n\n"
        f"Candidate answer (speech transcript):\n<candidate_answer>{_untrusted(state['last_answer'])}</candidate_answer>"
    )
    ev = _llm().structured(prompts.EVAL_SYSTEM, user, EvaluationOut, temperature=0.2).model_dump()
    if looks_like_injection(state["last_answer"]):
        # Defence in depth: whatever the model did, an answer that tries to steer the grader cannot score well.
        for k in ("technical_accuracy", "completeness", "relevance", "clarity"):
            ev[k] = min(ev[k], INJECTION_SCORE_CAP)
        note = "The answer contained an attempt to influence the scoring; that part was ignored."
        ev["incorrect"] = [note, *ev["incorrect"]][:6]
        if ev["answer_status"] == "answered":
            ev["answer_status"] = "off_topic"
    return {"pending_eval": ev}


def decide_next_action(state: InterviewState) -> dict:
    ev = state["pending_eval"]
    turn = state.get("turn", 0)
    answered_before = len([e for e in state.get("evaluations", []) if e["turn"] != turn])
    n_questions = len(state.get("asked_questions", []))
    max_q = state["max_questions"]
    duration = state["profile"]["duration_minutes"]
    elapsed = state.get("elapsed_minutes", 0.0)

    if state.get("ended_early"):
        return {"next_action": "end", "finish_reason": "candidate_ended"}
    if n_questions >= max_q:
        return {"next_action": "end", "finish_reason": "question_limit"}
    if elapsed >= duration:
        return {"next_action": "end", "finish_reason": "time_limit"}

    suggested = ev["suggested_action"]
    # Not enough time/questions left for another topic -> prefer follow-ups over new topics is fine; keep simple.
    if suggested == "clarify" and state.get("clarify_streak", 0) >= 1:
        suggested = "new_topic"  # don't nag twice in a row
    last_follow = state.get("current_topic")
    # Avoid endless probing on one topic: at most 2 consecutive questions per topic.
    same_topic_run = 0
    for q in reversed(state.get("asked_questions", [])):
        if q["turn"] != turn and q.get("topic") == last_follow:
            same_topic_run += 1
        else:
            break
    if suggested == "follow_up" and same_topic_run >= 2:
        suggested = "new_topic"
    return {"next_action": suggested, "finish_reason": ""}


def update_interview_state(state: InterviewState) -> dict:
    """Record the evaluated turn and adapt difficulty (pure function of the evaluation list -> idempotent)."""
    turn = state["turn"]
    ev = state["pending_eval"]
    record = {
        "turn": turn,
        "question": state["current_question"],
        "answer": state["last_answer"],
        "topic": state.get("current_topic", ""),
        "difficulty": state["difficulty"],
        **{k: ev[k] for k in ("technical_accuracy", "completeness", "relevance", "clarity")},
        "details": {
            k: ev[k]
            for k in ("right", "missing", "incorrect", "improved_answer", "how_to_improve", "answer_status")
        },
    }
    evals = _replace_turn(state.get("evaluations", []), record)
    history = [m for m in state.get("history", []) if not (m["turn"] == turn and m["role"] == "candidate")]
    history.append({"turn": turn, "role": "candidate", "text": state["last_answer"]})

    # difficulty = pure function of the evaluation list (idempotent on retry): step up on strong
    # answers, step down on weak ones, within 1..5.
    difficulty = LEVEL_DIFFICULTY.get(state["profile"]["level"], 3)
    for e in evals:
        score = _overall(e)
        if score >= 7.5:
            difficulty += 1
        elif score <= 4.0:
            difficulty -= 1
        difficulty = max(1, min(5, difficulty))
    return {"evaluations": evals, "history": history, "difficulty": difficulty}


def _fmt_eval_for_report(e: dict) -> str:
    d = e["details"]
    return (
        f"Q: {e['question']}\nA: {e['answer']}\nTopic: {e['topic']} | scores acc/comp/rel/clar: "
        f"{e['technical_accuracy']}/{e['completeness']}/{e['relevance']}/{e['clarity']}\n"
        f"Right: {d['right']}\nMissing: {d['missing']}\nIncorrect: {d['incorrect']}"
    )


def generate_final_report(state: InterviewState) -> dict:
    evals = state.get("evaluations", [])
    p = state["profile"]
    scores_overall = round(sum(_overall(e) for e in evals) / len(evals) * 10, 1) if evals else None
    user = (
        f"{_profile_text(p)}\nFinish reason: {state.get('finish_reason') or 'ended'}\n"
        f"Answers evaluated: {len(evals)}\n\n" + "\n\n".join(_fmt_eval_for_report(e) for e in evals)
        if evals
        else f"{_profile_text(p)}\nThe candidate gave no evaluated answers."
    )
    r = _llm().structured(prompts.REPORT_SYSTEM, user, ReportOut, temperature=0.4)
    report = r.model_dump()
    report["overall_score"] = scores_overall  # 0-100, computed from evaluations, never by the LLM
    report["finish_reason"] = state.get("finish_reason", "")
    return {"report": report, "closing_statement": r.closing_statement, "finished": True}
