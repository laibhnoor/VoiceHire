import os

os.environ["DATABASE_URL"] = "postgresql+psycopg://voicehire:voicehire_dev@localhost:5434/voicehire_test"
os.environ["STORAGE_DIR"] = "storage/test"

import pytest

from app.schemas.agent import EvaluationOut, PlanOut, QuestionOut, ReportOut
from app.services import llm_service


class FakeLLM:
    """Scripted stand-in for DeepSeek. Isolated-test use only."""

    def __init__(self):
        self.calls = []
        self.eval_queue = []  # EvaluationOut objects (or Exceptions) consumed in order
        self.fail_next = {}  # schema -> remaining failures
        self.n_q = 0

    def structured(self, system, user, schema, temperature=0.4):
        self.calls.append((schema.__name__, user))
        if self.fail_next.get(schema, 0) > 0:
            self.fail_next[schema] -= 1
            from app.core.errors import LLMError

            raise LLMError("boom")
        if schema is PlanOut:
            return PlanOut(topics=["Basics", "Data structures", "OOP", "Testing", "Concurrency"], approach="x")
        if schema is QuestionOut:
            self.n_q += 1
            return QuestionOut(ack="Thanks." if self.n_q > 1 else "Hi, I'm VoiceHire.", question=f"Question number {self.n_q}?", topic="t")
        if schema is EvaluationOut:
            return self.eval_queue.pop(0) if self.eval_queue else make_eval()
        if schema is ReportOut:
            return ReportOut(summary="s", strengths=["a"], weak_areas=["b"], learning_topics=["c"], closing_statement="Thanks, goodbye.")
        raise AssertionError(schema)


def make_eval(acc=8, comp=8, rel=9, clar=8, action="new_topic", status="answered", **kw):
    data = dict(technical_accuracy=acc, completeness=comp, relevance=rel, clarity=clar,
                right=["r"], missing=[], incorrect=[], improved_answer="better", how_to_improve="practice",
                answer_status=status, suggested_action=action)
    data.update(kw)
    return EvaluationOut(**data)


@pytest.fixture
def fake_llm(monkeypatch):
    f = FakeLLM()
    monkeypatch.setattr(llm_service, "_llm", f)
    return f


PROFILE = {"name": "Ada", "role": "Python Developer", "level": "Intermediate",
           "interview_type": "Technical", "duration_minutes": 10, "skills": ["asyncio"]}


@pytest.fixture(scope="session", autouse=True)
def _schema():
    from app.database.session import Base, engine
    import app.models  # noqa: F401

    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
