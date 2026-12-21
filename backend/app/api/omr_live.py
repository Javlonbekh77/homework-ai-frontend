"""/api/omr/test — jonli test tekshiruvi (kamera kadri -> "1 a", "2 c", ... javoblari).

  POST /api/omr/test/read-frame   multipart `frame` (JPEG, uzun tomoni ~1280px) + ixtiyoriy `expected_count`
                                  + ixtiyoriy `model` = "v2" (standart: harf daftar namunalari bilan sozlangan modeldan) | "v1" (eski)
  POST /api/omr/test/results      tasdiqlangan natija (test, o'quvchi, javoblar, tuzatishlar, baho)

Himoya (hozircha lab bilan bir xil):
  * LAB_PASSWORD o'rnatilgan bo'lsa `X-Lab-Password` sarlavhasi (o'rnatilmagan bo'lsa ochiq);
  * bitta mijozga soniyasiga 5 ta kadrdan ko'p emas (429);
  * kadr 2 MB gacha (413); kadr diskka yozilmaydi va hech qanday URL orqali berilmaydi.
Natijalar OMR_LIVE_RESULTS JSON fayliga yoziladi (keyin Firestore).
"""

from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.omr import handwriting_v2
from app.omr.live_test import read_frame
from app.omr.reader import decode_image
from app.omr.router import require_lab

router = APIRouter(prefix="/omr/test", tags=["omr-live"])

MAX_FRAME = int(os.getenv("OMR_MAX_FRAME_BYTES", str(2 * 1024 * 1024)))
RATE = 5  # kadr / soniya / mijoz
RESULTS_FILE = Path(os.getenv("OMR_LIVE_RESULTS", Path(__file__).resolve().parents[1] / "omr" / "data" / "live_results.json"))
ALLOWED = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}

_hits: dict[str, deque] = defaultdict(deque)
_busy = asyncio.Semaphore(int(os.getenv("OMR_LIVE_WORKERS", "2")))
_results_lock = asyncio.Lock()


def _client(request: Request) -> str:
    # tunnel ortida hamma so'rov 127.0.0.1 dan keladi: Cloudflare haqiqiy IP'ni shu sarlavhada beradi
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "?")


async def rate_limit(request: Request) -> None:
    now = time.monotonic()
    q = _hits[_client(request)]
    while q and now - q[0] > 1.0:
        q.popleft()
    if len(q) >= RATE:
        raise HTTPException(429, "Juda tez: soniyasiga 5 ta kadrdan ko'p yubormang")
    q.append(now)


@router.post("/read-frame", dependencies=[Depends(require_lab), Depends(rate_limit)])
async def read_frame_endpoint(
    request: Request,
    frame: UploadFile = File(...),
    expected_count: int | None = Form(None),
    model: Literal["v1", "v2"] = Form("v2"),
):
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_FRAME + 64 * 1024:
        raise HTTPException(413, "Kadr juda katta (maksimum 2 MB)")
    if (frame.content_type or "") not in ALLOWED:
        raise HTTPException(415, "Faqat JPEG, PNG yoki WebP kadr")
    if expected_count is not None and not 1 <= expected_count <= 100:
        raise HTTPException(422, "expected_count 1..100 oralig'ida bo'lsin")
    buf = bytearray()
    while chunk := await frame.read(256 * 1024):
        buf += chunk
        if len(buf) > MAX_FRAME:
            raise HTTPException(413, "Kadr juda katta (maksimum 2 MB)")
    async with _busy:
        img = await run_in_threadpool(decode_image, bytes(buf))
        if img is None:
            raise HTTPException(415, "Kadrni o'qib bo'lmadi")
        result = await run_in_threadpool(read_frame, img, expected_count)
        if model == "v2":
            result = await run_in_threadpool(handwriting_v2.reread, img, result)
        return result


class AnswerIn(BaseModel):
    q: int = Field(ge=1, le=100)
    read: Literal["a", "b", "c", "d"] | None = None  # skaner o'qigani
    final: Literal["a", "b", "c", "d"] | None = None  # yakuniy (tuzatilgan bo'lishi mumkin)
    corrected: bool = False  # o'qituvchi qo'lda tuzatgan
    correct: bool | None = None


class ResultIn(BaseModel):
    test_id: str = Field(min_length=1, max_length=80)
    variant: str | None = Field(default=None, max_length=8)
    student_id: str | None = Field(default=None, max_length=80)  # None -> "Nomsiz"
    answers: list[AnswerIn] = Field(min_length=1, max_length=100)
    score: int = Field(ge=0)
    total: int = Field(ge=1, le=100)
    grade: int | None = Field(default=None, ge=1, le=5)
    warnings: list[str] = Field(default_factory=list, max_length=20)


def _load() -> list[dict]:
    try:
        return json.loads(RESULTS_FILE.read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def _store(rows: list[dict]) -> None:
    RESULTS_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = RESULTS_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(RESULTS_FILE)


@router.post("/results", dependencies=[Depends(require_lab)])
async def save_result(body: ResultIn):
    if body.score > body.total:
        raise HTTPException(422, "Ball savollar sonidan katta bo'lishi mumkin emas")
    record = {"id": uuid.uuid4().hex, "saved_at": datetime.now(timezone.utc).isoformat(), **body.model_dump()}
    async with _results_lock:
        rows = await run_in_threadpool(_load)
        # bitta o'quvchi bitta testga qayta tekshirilsa, eskisi almashtiriladi
        if body.student_id:
            rows = [r for r in rows if not (r["test_id"] == body.test_id and r.get("student_id") == body.student_id)]
        rows.append(record)
        await run_in_threadpool(_store, rows)
    return {"id": record["id"], "saved": len(rows)}
