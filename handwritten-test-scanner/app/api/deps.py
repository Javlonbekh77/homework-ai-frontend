"""API uchun umumiy yordamchilar."""

from __future__ import annotations

from fastapi import HTTPException

from app.database.db import get_db


def scan_or_404(scan_id: str) -> dict:
    if not scan_id.isalnum() or len(scan_id) > 32:
        raise HTTPException(404, "Skan topilmadi")
    s = get_db().get_scan(scan_id)
    if not s:
        raise HTTPException(404, "Skan topilmadi")
    return s
