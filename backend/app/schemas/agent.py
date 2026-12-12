"""Structured LLM output schemas (validated + constrained)."""
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def _clip_list(v: list[str], n: int = 6) -> list[str]:
    return [str(x).strip()[:400] for x in v if str(x).strip()][:n]


class PlanOut(BaseModel):
    topics: list[str] = Field(min_length=2, max_length=12)
    approach: str = Field(max_length=600)

    @field_validator("topics")
    @classmethod
    def clean_topics(cls, v):
        return [t.strip()[:120] for t in v if t.strip()]


class QuestionOut(BaseModel):
    ack: str = Field(default="", max_length=300)  # brief spoken acknowledgement, may be empty
    question: str = Field(min_length=8, max_length=700)
    topic: str = Field(default="", max_length=120)


class EvaluationOut(BaseModel):
    technical_accuracy: int = Field(ge=0, le=10)
    completeness: int = Field(ge=0, le=10)
    relevance: int = Field(ge=0, le=10)
    clarity: int = Field(ge=0, le=10)
    right: list[str] = []
    missing: list[str] = []
    incorrect: list[str] = []
    improved_answer: str = Field(default="", max_length=2000)
    how_to_improve: str = Field(default="", max_length=800)
    answer_status: Literal["answered", "vague", "off_topic", "no_answer"] = "answered"
    suggested_action: Literal["follow_up", "new_topic", "clarify"] = "new_topic"

    @field_validator("right", "missing", "incorrect")
    @classmethod
    def clip(cls, v):
        return _clip_list(v)


class ReportOut(BaseModel):
    summary: str = Field(max_length=1500)
    strengths: list[str] = []
    weak_areas: list[str] = []
    incorrect_concepts: list[str] = []
    learning_topics: list[str] = []
    recommendations: list[str] = []
    closing_statement: str = Field(max_length=500)

    @field_validator("strengths", "weak_areas", "incorrect_concepts", "learning_topics", "recommendations")
    @classmethod
    def clip(cls, v):
        return _clip_list(v, 8)
