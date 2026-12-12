from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models import Evaluation, Interview
from app.services.progress_service import WEAK_BELOW, aggregate

router = APIRouter(prefix="/api/progress", tags=["progress"])


class TopicStat(BaseModel):
    topic: str
    attempts: int
    average: float  # 0-100
    latest: float
    first: float
    last_seen: datetime
    needs_work: bool


class TopicProgress(BaseModel):
    answered: int
    interviews: int
    topics: list[TopicStat]  # weakest first
    practice_role: str | None  # role of the most recent finished interview, for prefilling a practice session
    practice_level: str | None


@router.get("/topics", response_model=TopicProgress)
def topic_progress(db: Session = Depends(get_db)):
    """Topic performance across all finished interviews (answers from unfinished interviews are excluded)."""
    rows = db.execute(
        select(Evaluation, Interview)
        .join(Interview, Interview.id == Evaluation.interview_id)
        .where(Interview.status.in_(["completed", "ended_early"]))
        .order_by(Evaluation.created_at)
    ).all()
    data = [(e.topic, e.overall * 10, e.created_at) for e, _ in rows]
    topics = [TopicStat(**t, needs_work=t["average"] < WEAK_BELOW) for t in aggregate(data)]
    latest = rows[-1][1] if rows else None
    return TopicProgress(
        answered=len(rows), interviews=len({i.id for _, i in rows}), topics=topics,
        practice_role=latest.config["role"] if latest else None,
        practice_level=latest.config["level"] if latest else None,
    )
