from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

Level = Literal["Beginner", "Intermediate", "Experienced"]
InterviewType = Literal["Technical", "Behavioral", "Mixed"]


class InterviewCreate(BaseModel):
    candidate_name: str = Field(min_length=1, max_length=80)
    role: str = Field(min_length=2, max_length=80)
    level: Level
    interview_type: InterviewType
    duration_minutes: Literal[10, 20, 30]
    skills: list[str] = Field(default_factory=list, max_length=12)
    job_description: str = Field(default="", max_length=6000)  # optional JD / resume text

    @field_validator("job_description")
    @classmethod
    def clean_jd(cls, v: str) -> str:
        return v.replace("\x00", " ").strip()

    @field_validator("candidate_name", "role")
    @classmethod
    def strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 1:
            raise ValueError("must not be blank")
        return v

    @field_validator("skills")
    @classmethod
    def clean_skills(cls, v: list[str]) -> list[str]:
        out = []
        for s in v:
            s = " ".join(str(s).split())[:50]
            if s and s.lower() not in [x.lower() for x in out]:
                out.append(s)
        return out


class MessageOut(BaseModel):
    id: str
    seq: int
    role: str
    text: str
    audio_url: str | None = None
    created_at: datetime


class ScoreOut(BaseModel):
    technical_accuracy: float
    completeness: float
    relevance: float
    clarity: float
    overall: float  # 0-100


class EvaluationOutApi(BaseModel):
    question: str
    answer: str
    topic: str
    difficulty: int
    scores: ScoreOut
    right: list[str]
    missing: list[str]
    incorrect: list[str]
    improved_answer: str
    how_to_improve: str


class Progress(BaseModel):
    answered: int
    planned_questions: int
    elapsed_minutes: float
    duration_minutes: int


class InterviewSummary(BaseModel):
    id: str
    candidate_name: str
    role: str
    level: str
    interview_type: str
    duration_minutes: int
    status: str
    overall_score: float | None
    answered: int
    created_at: datetime
    ended_at: datetime | None
    actual_minutes: float | None = None


class DocumentOut(BaseModel):
    text: str
    chars: int
    truncated: bool


class InterviewDetail(InterviewSummary):
    skills: list[str]
    tailored: bool = False
    difficulty: int
    turn_seq: int
    progress: Progress
    messages: list[MessageOut]
    current_question: MessageOut | None


class StartResponse(BaseModel):
    interview: InterviewDetail
    message: MessageOut


class TranscribeResponse(BaseModel):
    transcript: str


class TurnResponse(BaseModel):
    transcript: str
    candidate_message: MessageOut
    interviewer_message: MessageOut | None
    closing_message: MessageOut | None = None
    finished: bool
    progress: Progress


class ReportOutApi(BaseModel):
    interview_id: str
    candidate_name: str
    role: str
    level: str
    interview_type: str
    duration_minutes: int
    date: datetime
    actual_duration_minutes: float | None
    status: str
    finish_reason: str
    overall_score: float | None
    averages: ScoreOut | None
    summary: str
    strengths: list[str]
    weak_areas: list[str]
    incorrect_concepts: list[str]
    learning_topics: list[str]
    recommendations: list[str]
    weak_topics: list[str] = []
    answers: list[EvaluationOutApi]
