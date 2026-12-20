"""Baholash: faqat tanish va ko'rib chiqishdan keyin, kalit bilan."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.api.deps import scan_or_404
from app.database.db import get_db
from app.schemas.api import GradeIn
from app.services.grading_service import grade

router = APIRouter(prefix="/api/scans", tags=["grading"])


@router.post("/{scan_id}/grade")
def grade_scan(scan_id: str, body: GradeIn) -> dict:
    s = scan_or_404(scan_id)
    db = get_db()
    key = db.get_answer_key(body.answer_key_id)
    if not key:
        raise HTTPException(404, "Kalit topilmadi")
    res = grade(s["result"], db.get_corrections(scan_id), key["answers"], body.expected_question_count or s["expected"])
    res["answer_key_id"] = key["id"]
    db.save_grade(scan_id, key["id"], res)
    return res


@router.get("/{scan_id}/result")
def get_result(scan_id: str) -> dict:
    scan_or_404(scan_id)
    r = get_db().get_grade(scan_id)
    if not r:
        raise HTTPException(404, "Bu skan hali baholanmagan")
    return r
