"""/api/lab/omr — OMR sinov laboratoriyasi uchun alohida router.

  GET  /api/lab/omr/ping     parolni tekshirish
  POST /api/lab/omr/read     multipart `image` -> misollar, javoblar, ishonch, koordinatalar (0..1)
  POST /api/lab/omr/samples  tasdiqlangan to'g'ri qiymatlar -> belgi kesmalari diskka (qayta o'qitish uchun)

Himoya:
  * hamma so'rovlar `X-Lab-Password` sarlavhasi bilan; LAB_PASSWORD o'rnatilmagan bo'lsa — 503;
  * IP bo'yicha: 10 ta xato paroldan keyin 5 daqiqa blok;
  * rasm hajmi OMR_MAX_BYTES (standart 8 MB), o'lchami 40 Mpx gacha;
  * rasmlar va kesmalar hech qanday ochiq URL orqali berilmaydi: o'qilgan sahifa faqat
    xotirada (2 soat), kesmalar OMR_DATA_DIR ga (standart app/omr/data, StaticFiles'ga ulanmagan).
"""

from __future__ import annotations

import asyncio
import hmac
import json
import os
import re
import time
import uuid
from collections import OrderedDict
from pathlib import Path

import cv2
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from .digits import CLASSES
from .reader import PageResult, decode_image, read_page

router = APIRouter(prefix="/lab/omr", tags=["lab-omr"])

MAX_BYTES = int(os.getenv("OMR_MAX_BYTES", str(8 * 1024 * 1024)))
DATA_DIR = Path(os.getenv("OMR_DATA_DIR", Path(__file__).resolve().parent / "data"))
CACHE_TTL = 2 * 60 * 60
CACHE_SIZE = 50
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}

_cache: OrderedDict[str, tuple[float, PageResult]] = OrderedDict()
_failures: dict[str, tuple[int, float]] = {}
_busy = asyncio.Semaphore(int(os.getenv("OMR_CONCURRENCY", "2")))


# ------------------------------------------------------------------ himoya


async def require_lab(request: Request) -> None:
    expected = os.getenv("LAB_PASSWORD")
    if not expected:
        raise HTTPException(503, "Lab o'chirilgan: LAB_PASSWORD o'rnatilmagan")
    ip = request.client.host if request.client else "?"
    count, since = _failures.get(ip, (0, 0.0))
    if count >= 10 and time.time() - since < 300:
        raise HTTPException(429, "Juda ko'p urinish. 5 daqiqadan keyin qayta urining")
    given = request.headers.get("x-lab-password", "")
    if not hmac.compare_digest(given.encode(), expected.encode()):
        _failures[ip] = (count + 1 if time.time() - since < 300 else 1, time.time())
        await asyncio.sleep(0.5)
        raise HTTPException(401, "Parol noto'g'ri")
    _failures.pop(ip, None)


def _remember(result: PageResult) -> str:
    now = time.time()
    for k in [k for k, (t, _) in _cache.items() if now - t > CACHE_TTL]:
        del _cache[k]
    while len(_cache) >= CACHE_SIZE:
        _cache.popitem(last=False)
    read_id = uuid.uuid4().hex
    _cache[read_id] = (now, result)
    return read_id


# ------------------------------------------------------------------ endpointlar


@router.get("/ping", dependencies=[Depends(require_lab)])
async def ping():
    return {"ok": True, "classes": CLASSES, "max_bytes": MAX_BYTES}


@router.post("/read", dependencies=[Depends(require_lab)])
async def read(request: Request, image: UploadFile = File(...)):
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BYTES + 64 * 1024:
        raise HTTPException(413, f"Rasm juda katta (maksimum {MAX_BYTES // (1024 * 1024)} MB)")
    if (image.content_type or "") not in ALLOWED_TYPES:
        raise HTTPException(415, "Faqat JPEG, PNG yoki WebP rasm")
    buf = bytearray()
    while chunk := await image.read(256 * 1024):
        buf += chunk
        if len(buf) > MAX_BYTES:
            raise HTTPException(413, f"Rasm juda katta (maksimum {MAX_BYTES // (1024 * 1024)} MB)")

    t0 = time.perf_counter()
    async with _busy:
        img = await run_in_threadpool(decode_image, bytes(buf))
        if img is None:
            raise HTTPException(415, "Rasmni o'qib bo'lmadi (JPEG, PNG yoki WebP yuboring)")
        result = await run_in_threadpool(read_page, img)
    return {"read_id": _remember(result), "elapsed_ms": round((time.perf_counter() - t0) * 1000), **result.to_json()}


ANSWER_RE = re.compile(r"^-?\d{1,6}$")


class SampleItem(BaseModel):
    index: int = Field(ge=0, le=200)
    answer: str | None = Field(default=None, max_length=8)  # to'rtburchakdagi to'g'ri qiymat
    problem: str | None = Field(default=None, max_length=8)  # doiradagi to'g'ri misol raqami


class SamplesIn(BaseModel):
    read_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    items: list[SampleItem] = Field(max_length=200)


def _save(folder: Path, name: str, crop, label: str, meta: dict) -> None:
    cv2.imwrite(str(folder / f"{name}.png"), crop)
    (folder / f"{name}.json").write_text(json.dumps({"label": label, **meta}, ensure_ascii=False))


@router.post("/samples", dependencies=[Depends(require_lab)])
async def samples(body: SamplesIn):
    entry = _cache.get(body.read_id)
    if entry is None:
        raise HTTPException(404, "Bu o'qish topilmadi yoki muddati o'tdi — rasmni qayta yuboring")
    result = entry[1]
    folder = DATA_DIR / "samples" / body.read_id
    folder.mkdir(parents=True, exist_ok=True)

    saved, skipped, summary = 0, [], []
    for it in body.items:
        if it.index >= len(result.items):
            skipped.append({"index": it.index, "reason": "bunday misol yo'q"})
            continue
        item = result.items[it.index]
        for kind, truth, shape in (("answer", it.answer, item.answer), ("problem", it.problem, item.problem)):
            if truth is None:
                continue
            truth = truth.strip()
            if not ANSWER_RE.match(truth):
                skipped.append({"index": it.index, "field": kind, "reason": "faqat butun son"})
                continue
            if shape is None:
                skipped.append({"index": it.index, "field": kind, "reason": "to'rtburchak topilmagan"})
                continue
            if len(shape.chars) != len(truth):
                # belgilar soni mos kelmasa (ikki raqam yopishgan yoki bo'lingan) — belgi kesmalari saqlanmaydi
                skipped.append({"index": it.index, "field": kind, "reason": f"{len(shape.chars)} ta belgi ajratildi, qiymatda {len(truth)} ta"})
                continue
            for k, (crop, label) in enumerate(zip(shape.chars, truth)):
                predicted = shape.text[k] if k < len(shape.text) else None
                _save(folder, f"{it.index:03d}_{kind}_{k}", crop, label,
                      {"read_id": body.read_id, "item": it.index, "field": kind, "predicted": predicted,
                       "conf": round(shape.char_confs[k], 3) if k < len(shape.char_confs) else None})
                saved += 1
            summary.append({"index": it.index, "field": kind, "truth": truth, "read": shape.text, "conf": round(shape.conf, 3)})

    with (folder / "session.jsonl").open("a") as f:
        f.write(json.dumps({"ts": time.time(), "items": summary}, ensure_ascii=False) + "\n")
    return {"saved_chars": saved, "saved_fields": len(summary), "skipped": skipped}
