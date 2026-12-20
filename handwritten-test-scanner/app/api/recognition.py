"""POST /api/recognize - rasmni tanish."""

from __future__ import annotations

import logging
import uuid

import cv2
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.config import SETTINGS
from app.core.recognition import MODES, ModelMissing
from app.database.db import get_db
from app.services.recognition_service import recognize
from app.utils.image_io import ImageError, decode_image

router = APIRouter(prefix="/api", tags=["recognition"])
log = logging.getLogger("hts.api")
ALLOWED = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}


@router.post("/recognize")
async def recognize_endpoint(
    file: UploadFile = File(...),
    expected_question_count: int | None = Form(default=None),
    recognition_mode: str = Form(default=None),
    debug: bool = Form(default=False),
) -> dict:
    mode = recognition_mode or SETTINGS.default_mode
    if mode not in MODES:
        raise HTTPException(422, f"recognition_mode: {' yoki '.join(MODES)}")
    if expected_question_count is not None and not 1 <= expected_question_count <= 100:
        raise HTTPException(422, "expected_question_count 1 dan 100 gacha bo'lishi kerak")
    if (file.content_type or "") not in ALLOWED:
        raise HTTPException(415, "Faqat JPEG, PNG yoki WebP rasm yuboring")
    limit = SETTINGS.max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"Rasm {SETTINGS.max_upload_mb} MB dan katta")
    try:
        img = decode_image(data)
    except ImageError as exc:
        raise HTTPException(422, str(exc)) from exc

    db = get_db()
    scan_id = uuid.uuid4().hex[:12]
    folder = SETTINGS.data_dir / "scans" / scan_id
    try:
        result = await run_in_threadpool(recognize, img, mode, expected_question_count, folder / "debug" if debug else None, scan_id)
    except ModelMissing as exc:
        raise HTTPException(503, str(exc)) from exc
    folder.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(folder / "original.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    cv2.imwrite(str(folder / "annotated.jpg"), result.pop("_annotated"), [cv2.IMWRITE_JPEG_QUALITY, 88])
    glyph_dir = folder / "glyphs"
    glyph_dir.mkdir(exist_ok=True)
    for gid, mask in result.pop("_glyph_masks").items():
        cv2.imwrite(str(glyph_dir / f"{gid}.png"), mask)
    result["annotated_image_url"] = f"/api/scans/{scan_id}/annotated"
    result["original_image_url"] = f"/api/scans/{scan_id}/original"
    db.add_scan(scan_id, mode, expected_question_count, result, folder)
    return result
