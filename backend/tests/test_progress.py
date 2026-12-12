from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.database.session import SessionLocal
from app.main import app
from app.models import Candidate, Evaluation, Interview
from app.services.progress_service import aggregate, normalize_topic, weak_topics

T0 = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest.mark.parametrize("raw,expected", [
    ("pandas fundamentals: loading, inspecting, and manipulating DataFrames", "pandas fundamentals"),
    ("REST APIs - idempotency and verbs", "REST APIs"),
    ("  Async   IO. ", "Async IO"),
    ("", "General"),
    ("x" * 200, "x" * 60),
])
def test_normalize_topic(raw, expected):
    assert normalize_topic(raw) == expected


def test_aggregate_groups_case_insensitively_and_sorts_weakest_first():
    rows = [
        ("SQL: joins", 40.0, T0), ("sql", 60.0, T0 + timedelta(days=1)),
        ("Python basics", 90.0, T0), ("asyncio", 20.0, T0),
    ]
    out = aggregate(rows)
    assert [t["topic"] for t in out] == ["asyncio", "sql", "Python basics"]
    sql = out[1]
    assert (sql["attempts"], sql["average"], sql["first"], sql["latest"]) == (2, 50.0, 40.0, 60.0)
    assert weak_topics(rows) == ["asyncio", "sql"]  # below the 60 threshold, weakest first
    assert weak_topics([("Python basics", 90.0, T0)]) == []


def _seed(db, status, topic, scores):
    cand = Candidate(name="Prog Check")
    it = Interview(candidate=cand, status=status, config={"role": "Data Scientist", "level": "Beginner", "interview_type": "Technical", "duration_minutes": 10, "skills": []})
    db.add_all([cand, it])
    db.flush()
    for i, s in enumerate(scores):
        db.add(Evaluation(interview_id=it.id, question_message_id="q", answer_message_id="a", question="q", answer="a", topic=topic,
                          technical_accuracy=s, completeness=s, relevance=s, clarity=s, details={}, created_at=T0 + timedelta(hours=i)))
    db.commit()


def test_topic_progress_endpoint_uses_only_finished_interviews():
    with SessionLocal() as db:
        for t in ("reports", "evaluations", "messages", "interviews", "candidates"):
            db.execute(text(f"delete from {t}"))
        db.commit()
        c = TestClient(app)
        empty = c.get("/api/progress/topics").json()
        assert empty["answered"] == 0 and empty["topics"] == [] and empty["practice_role"] is None  # nothing invented
        _seed(db, "completed", "Statistics: hypothesis tests", [3, 4])
        _seed(db, "ended_early", "pandas", [9])
        _seed(db, "in_progress", "Secret unfinished topic", [1])
    body = c.get("/api/progress/topics").json()
    assert body["answered"] == 3 and body["interviews"] == 2
    names = [t["topic"] for t in body["topics"]]
    assert names == ["Statistics", "pandas"] and "Secret unfinished topic" not in names
    stats = body["topics"][0]
    assert stats["needs_work"] is True and stats["attempts"] == 2 and stats["average"] == 35.0
    assert body["topics"][1]["needs_work"] is False
    assert body["practice_role"] == "Data Scientist"


def test_report_lists_weak_topics_only_below_threshold():
    from app.models import Report

    with SessionLocal() as db:
        cand = Candidate(name="Weak Check")
        it = Interview(candidate=cand, status="completed", started_at=T0, ended_at=T0 + timedelta(minutes=5), overall_score=50.0,
                       config={"role": "Python Developer", "level": "Intermediate", "interview_type": "Technical", "duration_minutes": 10, "skills": []})
        db.add_all([cand, it])
        db.flush()
        for topic, s in (("asyncio: event loop", 2), ("Python basics", 9)):
            db.add(Evaluation(interview_id=it.id, question_message_id="q", answer_message_id="a", question="q", answer="a", topic=topic,
                              technical_accuracy=s, completeness=s, relevance=s, clarity=s, details={}, created_at=T0))
        db.add(Report(interview_id=it.id, content={"summary": "s", "strengths": [], "weak_areas": [], "incorrect_concepts": [],
                                                   "learning_topics": [], "recommendations": [], "closing_statement": "c", "overall_score": 50.0}))
        db.commit()
        iid = it.id
    body = TestClient(app).get(f"/api/interviews/{iid}/report").json()
    assert body["weak_topics"] == ["asyncio"]
