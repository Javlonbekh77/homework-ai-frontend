"""API so'rov/javob sxemalari (Pydantic)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class CorrectionIn(BaseModel):
    action: Literal["confirm", "set", "reject", "add"]
    pair_id: int | None = None
    question: int | None = Field(default=None, ge=1, le=100)
    answer: str | None = None

    @field_validator("answer")
    @classmethod
    def _letter(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip().upper()
        if v not in {"A", "B", "C", "D"}:
            raise ValueError("Javob A, B, C yoki D bo'lishi kerak")
        return v


class CorrectionsIn(BaseModel):
    corrections: list[CorrectionIn] = Field(min_length=1, max_length=300)


class AnswerKeyIn(BaseModel):
    name: str = Field(default="Kalit", max_length=120)
    answers: dict[int, str] = Field(min_length=1, max_length=100)

    @field_validator("answers")
    @classmethod
    def _check(cls, v: dict[int, str]) -> dict[int, str]:
        out = {}
        for q, a in v.items():
            if not 1 <= int(q) <= 100:
                raise ValueError(f"Savol raqami 1..100 bo'lishi kerak: {q}")
            a = str(a).strip().upper()
            if a not in {"A", "B", "C", "D"}:
                raise ValueError(f"{q}-savol javobi A-D bo'lishi kerak: {a!r}")
            out[int(q)] = a
        return out


class GradeIn(BaseModel):
    answer_key_id: str
    expected_question_count: int | None = Field(default=None, ge=1, le=100)


class LabelIn(BaseModel):
    """Tasdiqlangan juftlikning belgilarini datasetga qo'shish (faqat foydalanuvchi so'rasa)."""

    pair_id: int
    number: str = Field(pattern=r"^[0-9]{1,3}$")
    letter: str = Field(pattern=r"^[ABCDabcd]$")
    writer: str = Field(default="unknown", max_length=60, pattern=r"^[\w\- .]+$")
