"""Javob kalitlari."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.database.db import get_db
from app.schemas.api import AnswerKeyIn

router = APIRouter(prefix="/api/answer-keys", tags=["answer-keys"])


@router.post("")
def create_key(body: AnswerKeyIn) -> dict:
    key_id = get_db().add_answer_key(body.name, body.answers)
    qs = sorted(body.answers)
    gaps = [q for q in range(1, qs[-1] + 1) if q not in body.answers]
    return {"id": key_id, "name": body.name, "count": len(qs), "missing_in_key": gaps}


@router.get("")
def list_keys() -> list[dict]:
    return get_db().list_answer_keys()


@router.get("/{key_id}")
def get_key(key_id: str) -> dict:
    k = get_db().get_answer_key(key_id)
    if not k:
        raise HTTPException(404, "Kalit topilmadi")
    return k
