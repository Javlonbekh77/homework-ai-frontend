"""Skanlar: natija, rasmlar, kesmalar, tuzatishlar, belgilarni datasetga qo'shish."""

from __future__ import annotations

import cv2
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from app.api.deps import scan_or_404
from app.database.db import get_db
from app.schemas.api import CorrectionsIn, LabelIn
from app.services import dataset_service
from app.services.grading_service import CorrectionError, effective_answers, validate_correction
from app.services.recognition_service import crop, encode_jpeg

router = APIRouter(prefix="/api/scans", tags=["scans"])


@router.get("")
def list_scans() -> list[dict]:
    return get_db().list_scans()


@router.get("/{scan_id}")
def get_scan(scan_id: str) -> dict:
    s = scan_or_404(scan_id)
    corr = get_db().get_corrections(scan_id)
    return {"scan_id": scan_id, "raw": s["result"], "corrections": corr, "effective_answers": effective_answers(s["result"], corr)}


@router.get("/{scan_id}/annotated")
def annotated(scan_id: str) -> FileResponse:
    s = scan_or_404(scan_id)
    return FileResponse(s["folder"] / "annotated.jpg", media_type="image/jpeg")


@router.get("/{scan_id}/original")
def original(scan_id: str) -> FileResponse:
    s = scan_or_404(scan_id)
    return FileResponse(s["folder"] / "original.jpg", media_type="image/jpeg")


@router.get("/{scan_id}/crops/{pair_id}")
def pair_crop(scan_id: str, pair_id: int) -> Response:
    s = scan_or_404(scan_id)
    pair = next((a for a in s["result"]["answers"] if a["pair_id"] == pair_id), None)
    if not pair:
        raise HTTPException(404, "Juftlik topilmadi")
    img = cv2.imread(str(s["folder"] / "original.jpg"))
    return Response(encode_jpeg(crop(img, pair["bounding_box"], 0.35)), media_type="image/jpeg")


@router.post("/{scan_id}/corrections")
def add_corrections(scan_id: str, body: CorrectionsIn) -> dict:
    s = scan_or_404(scan_id)
    pair_ids = {a["pair_id"] for a in s["result"]["answers"]}
    try:
        items = [validate_correction(c.model_dump(exclude_none=True), pair_ids) for c in body.corrections]
    except CorrectionError as exc:
        raise HTTPException(422, str(exc)) from exc
    db = get_db()
    db.add_corrections(scan_id, items)
    corr = db.get_corrections(scan_id)
    return {"saved": len(items), "effective_answers": effective_answers(s["result"], corr)}


@router.post("/{scan_id}/label")
def label_characters(scan_id: str, body: LabelIn) -> dict:
    """Foydalanuvchi tasdiqlagan juftlik belgilarini datasetga yozadi (andozalar bankini kengaytirish uchun)."""
    s = scan_or_404(scan_id)
    pair = next((a for a in s["result"]["answers"] if a["pair_id"] == body.pair_id), None)
    if not pair:
        raise HTTPException(404, "Juftlik topilmadi")
    ids = pair.get("number_glyph_ids", [])
    if len(ids) != len(body.number):
        raise HTTPException(422, f"Son {len(ids)} ta belgidan iborat, lekin {len(body.number)} ta raqam berildi")
    saved = []
    for gid, ch in [*zip(ids, body.number), (pair["letter_glyph_id"], body.letter)]:
        mask = cv2.imread(str(s["folder"] / "glyphs" / f"{gid}.png"), cv2.IMREAD_GRAYSCALE)
        if mask is None:
            raise HTTPException(410, "Belgi kesmasi saqlanmagan")
        saved.append(str(dataset_service.save_sample(mask, ch, body.writer, scan_id).name))
    return {"saved": saved, "note": "Bankni yangilash: python -m scripts.build_template_bank (va train_classifier)"}
