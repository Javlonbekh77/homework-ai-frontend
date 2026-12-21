"""/api/omr/sheet — doirachali test blankini jonli o'qish (bubble_sheet_reader).

  POST /api/omr/sheet/read-frame   multipart `frame` (JPEG, uzun tomoni ~1280px)
                                   + ixtiyoriy `meta_hint` (JSON: oldingi kadrda QR'dan o'qilgan maket)

Javob: {sheets: [{meta, qr, status, corners, student_number, answers: [...]}], quality, ms}.
Koordinatalar asl kadr bo'yicha 0..1. Kadr diskka yozilmaydi.
Himoya jonli test tekshiruvi bilan bir xil: LAB_PASSWORD (bo'lsa), soniyasiga 6 kadr, 2 MB.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.omr.bubble_sheet_reader import parse_meta, read_frame
from app.omr.reader import decode_image
from app.omr.router import require_lab

router = APIRouter(prefix="/omr/sheet", tags=["omr-sheet"])

MAX_FRAME = int(os.getenv("OMR_MAX_FRAME_BYTES", str(2 * 1024 * 1024)))
RATE = 6
ALLOWED = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}

_hits: dict[str, deque] = defaultdict(deque)
_busy = asyncio.Semaphore(int(os.getenv("OMR_SHEET_WORKERS", "2")))


def _client(request: Request) -> str:
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "?")


async def rate_limit(request: Request) -> None:
    now = time.monotonic()
    q = _hits[_client(request)]
    while q and now - q[0] > 1.0:
        q.popleft()
    if len(q) >= RATE:
        raise HTTPException(429, "Juda tez: soniyasiga 6 ta kadrdan ko'p yubormang")
    q.append(now)


@router.post("/read-frame", dependencies=[Depends(require_lab), Depends(rate_limit)])
async def read_frame_endpoint(request: Request, frame: UploadFile = File(...), meta_hint: str | None = Form(None)):
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_FRAME + 64 * 1024:
        raise HTTPException(413, "Kadr juda katta (maksimum 2 MB)")
    if (frame.content_type or "") not in ALLOWED:
        raise HTTPException(415, "Faqat JPEG, PNG yoki WebP kadr")
    hint = None
    if meta_hint:
        hint = parse_meta(meta_hint)
        if hint is None:
            raise HTTPException(422, "meta_hint noto'g'ri")
    buf = bytearray()
    while chunk := await frame.read(256 * 1024):
        buf += chunk
        if len(buf) > MAX_FRAME:
            raise HTTPException(413, "Kadr juda katta (maksimum 2 MB)")
    async with _busy:
        img = await run_in_threadpool(decode_image, bytes(buf))
        if img is None:
            raise HTTPException(415, "Kadrni o'qib bo'lmadi")
        res = await run_in_threadpool(read_frame, img, hint)
    if os.getenv("OMR_SHEET_DEBUG"):
        q = res["quality"]
        logging.getLogger("omr_sheet").warning(
            "frame %sx%s ms=%s markers=%s blur=%s(%s) dark=%s(%s) small=%s sheets=%s",
            img.shape[1], img.shape[0], res["ms"], q.get("markers"), q["blur"], q["lap_var"], q["dark"], q["brightness"], q["too_small"],
            [
                {k: s.get(k) for k in ("status", "qr", "skew", "markers", "bubble_px", "student_number")}
                | {"marked": sum(a["status"] != "blank" for a in s["answers"]), "meta": (s["meta"] or {}).get("t")}
                for s in res["sheets"]
            ],
        )
    # javobni yengillashtirish: ichki maydonlar mijozga kerak emas
    for s in res["sheets"]:
        s.pop("levels", None)
    return json.loads(json.dumps(res, default=float))
