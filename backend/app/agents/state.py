from typing import Any, TypedDict


class InterviewState(TypedDict, total=False):
    # inputs
    phase: str  # start | turn | finalize
    interview_id: str
    profile: dict[str, Any]  # name, role, level, interview_type, duration_minutes, skills
    turn: int  # id of the current candidate turn (idempotency key)
    last_answer: str
    elapsed_minutes: float
    ended_early: bool

    # persistent interview state
    difficulty: int  # 1..5
    max_questions: int
    plan_topics: list[str]
    plan_approach: str
    topic_index: int
    asked_questions: list[dict]  # {turn, text, topic}
    history: list[dict]  # {turn, role, text}
    evaluations: list[dict]  # {turn, question, answer, topic, difficulty, scores..., details...}
    current_question: str
    current_topic: str
    clarify_streak: int

    # per-turn working values (overwritten each turn)
    pending_eval: dict
    next_action: str  # follow_up | new_topic | clarify | end
    finish_reason: str
    finished: bool

    # outputs
    ack: str
    next_question: str
    report: dict
    closing_statement: str
