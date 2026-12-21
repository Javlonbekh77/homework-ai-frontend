"""/api/lab/omr — OMR sinov laboratoriyasi uchun alohida router.

  GET  /api/lab/omr/ping     parolni tekshirish
  POST /api/lab/omr/read     multipart `image` -> misollar, javoblar, ishonch, koordinatalar (0..1)
  POST /api/lab/omr/samples  tasdiqlangan to'g'ri qiymatlar -> belgi kesmalari diskka (qayta o'qitish uchun)
  GET  /api/lab/omr/real     eval to'plamidagi sahifalar (tests/real/labels.csv)
  GET  /api/lab/omr/real/{n}/thumb  sahifaning kichik surati (faqat parol bilan, "Bu qaysi sahifa?" uchun)
  POST /api/lab/omr/real     asl surat -> tests/real/NN_x.jpg, to'g'ri javoblar -> labels.csv

  POST /api/lab/omr/test-sheet  multipart `image` -> test varag'idagi barcha "son + harf" juftlari
                                ixtiyoriy `model` = "v2" (standart: harflar daftar namunalari bilan
                                sozlangan modeldan; handwriting_v2.py) | "v1" (eski)
  POST /api/lab/omr/written    multipart `image` -> nazorat ishi qatorlari (lokal AI, OLLAMA_URL) + kod tekshiruvi

Himoya:
  * LAB_PASSWORD o'rnatilgan bo'lsa, hamma so'rovlar `X-Lab-Password` sarlavhasi bilan;
    o'rnatilmagan bo'lsa lab ochiq (parolsiz) ishlaydi;
  * IP bo'yicha: 10 ta xato paroldan keyin 5 daqiqa blok;
  * rasm hajmi OMR_MAX_BYTES (standart 8 MB), o'lchami 40 Mpx gacha;
  * rasmlar va kesmalar hech qanday ochiq URL orqali berilmaydi: o'qilgan sahifa faqat
    xotirada (2 soat), kesmalar OMR_DATA_DIR ga (standart app/omr/data, StaticFiles'ga ulanmagan).
"""

from __future__ import annotations

import asyncio
import csv
import hmac
import json
import os
import re
import time
import uuid
from collections import OrderedDict
from pathlib import Path
from typing import Literal

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from . import handwriting_v2, written
from .digits import CLASSES
from .reader import PageResult, decode_image, read_page
from .sheet_reader import read_sheet

router = APIRouter(prefix="/lab/omr", tags=["lab-omr"])

MAX_BYTES = int(os.getenv("OMR_MAX_BYTES", str(8 * 1024 * 1024)))
DATA_DIR = Path(os.getenv("OMR_DATA_DIR", Path(__file__).resolve().parent / "data"))
REAL_DIR = Path(os.getenv("OMR_REAL_DIR", Path(__file__).resolve().parent / "tests" / "real"))
CACHE_TTL = 2 * 60 * 60
CACHE_SIZE = 50
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}

class Entry:
    """Xotiradagi o'qish: natija va asl surat baytlari (eval to'plamiga saqlash uchun)."""

    def __init__(self, result: PageResult, raw: bytes):
        self.at = time.time()
        self.result, self.raw = result, raw
        self.real_file: str | None = None  # tests/real ga saqlangan bo'lsa, fayl nomi


_cache: OrderedDict[str, Entry] = OrderedDict()
_real_lock = asyncio.Lock()
_failures: dict[str, tuple[int, float]] = {}
_busy = asyncio.Semaphore(int(os.getenv("OMR_CONCURRENCY", "2")))


# ------------------------------------------------------------------ himoya


async def require_lab(request: Request) -> None:
    expected = os.getenv("LAB_PASSWORD")
    if not expected:
        return  # parol o'rnatilmagan: lab ochiq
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


def _remember(result: PageResult, raw: bytes) -> str:
    now = time.time()
    for k in [k for k, e in _cache.items() if now - e.at > CACHE_TTL]:
        del _cache[k]
    while len(_cache) >= CACHE_SIZE:
        _cache.popitem(last=False)
    read_id = uuid.uuid4().hex
    _cache[read_id] = Entry(result, raw)
    return read_id


def _entry(read_id: str) -> Entry:
    entry = _cache.get(read_id)
    if entry is None:
        raise HTTPException(404, "Bu o'qish topilmadi yoki muddati o'tdi — rasmni qayta yuboring")
    return entry


# ------------------------------------------------------------------ endpointlar


@router.get("/ping", dependencies=[Depends(require_lab)])
async def ping():
    return {"ok": True, "classes": CLASSES, "max_bytes": MAX_BYTES}


async def _image_bytes(request: Request, image: UploadFile) -> bytes:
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
    return bytes(buf)


@router.post("/test-sheet", dependencies=[Depends(require_lab)])
async def test_sheet(request: Request, image: UploadFile = File(...), model: Literal["v1", "v2"] = Form("v2")):
    raw = await _image_bytes(request, image)
    async with _busy:
        img = await run_in_threadpool(decode_image, raw)
        if img is None:
            raise HTTPException(415, "Rasmni o'qib bo'lmadi (JPEG, PNG yoki WebP yuboring)")
        result = await run_in_threadpool(read_sheet, img)
        out = result.to_json()
        if model == "v2":
            out = await run_in_threadpool(handwriting_v2.reread_pairs, img, out)
    return out


_vlm_busy = asyncio.Semaphore(1)  # lokal AI bitta rasmni o'qiydi (16 GB xotira)


@router.post("/written", dependencies=[Depends(require_lab)])
async def written_work(request: Request, image: UploadFile = File(...)):
    """Nazorat ishi: lokal AI yozuvni matnga o'tkazadi, hisob va tenglamalarni kod tekshiradi."""
    raw = await _image_bytes(request, image)
    if _vlm_busy.locked():
        raise HTTPException(429, "AI boshqa rasmni o'qiyapti — biroz kutib qayta yuboring")
    async with _vlm_busy:
        try:
            return await run_in_threadpool(written.read_written, raw)
        except written.VlmUnavailable as e:
            raise HTTPException(503, "Lokal AI ulanmagan: kompyuterda Ollama ishga tushirilmagan") from e
        except ValueError as e:
            raise HTTPException(415, str(e)) from e


@router.post("/read", dependencies=[Depends(require_lab)])
async def read(request: Request, image: UploadFile = File(...)):
    buf = await _image_bytes(request, image)
    t0 = time.perf_counter()
    async with _busy:
        img = await run_in_threadpool(decode_image, bytes(buf))
        if img is None:
            raise HTTPException(415, "Rasmni o'qib bo'lmadi (JPEG, PNG yoki WebP yuboring)")
        result = await run_in_threadpool(read_page, img)
    return {"read_id": _remember(result, bytes(buf)), "elapsed_ms": round((time.perf_counter() - t0) * 1000), **result.to_json()}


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
    result = _entry(body.read_id).result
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


# ------------------------------------------------------------------ eval to'plami (tests/real)

LABELS = "labels.csv"
FILE_RE = re.compile(r"^(\d{2,3})_([a-z])\.jpg$")


def read_labels(folder: Path | None = None) -> list[dict]:
    """labels.csv: sahifa,misol,javob (sahifa - "01" kabi, fayl nomidagi raqam)."""
    path = (folder or REAL_DIR) / LABELS
    if not path.exists():
        return []
    with path.open(newline="") as f:
        return [
            {"sahifa": r["sahifa"].strip(), "misol": r["misol"].strip(), "javob": r["javob"].strip()}
            for r in csv.DictReader(f)
            if r.get("sahifa")
        ]


def _write_labels(rows: list[dict], folder: Path) -> None:
    rows = sorted(rows, key=lambda r: (int(r["sahifa"]), int(r["misol"]) if r["misol"].lstrip("-").isdigit() else 0))
    tmp = folder / (LABELS + ".tmp")
    with tmp.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["sahifa", "misol", "javob"])
        w.writeheader()
        w.writerows(rows)
    tmp.replace(folder / LABELS)


def real_pages(folder: Path | None = None) -> dict[int, list[str]]:
    """Sahifa raqami -> fayllar (01_a.jpg, 01_b.jpg ...)."""
    folder = folder or REAL_DIR
    pages: dict[int, list[str]] = {}
    if folder.exists():
        for f in sorted(folder.iterdir()):
            m = FILE_RE.match(f.name)
            if m:
                pages.setdefault(int(m.group(1)), []).append(f.name)
    return pages


class RealLabel(BaseModel):
    misol: str = Field(max_length=8)
    javob: str = Field(max_length=8)


class RealIn(BaseModel):
    read_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    page: int | None = Field(default=None, ge=1, le=999)  # None - yangi sahifa
    labels: list[RealLabel] = Field(max_length=200)


@router.get("/real", dependencies=[Depends(require_lab)])
async def real_list():
    labels = read_labels()
    return {
        "pages": [
            {"page": n, "files": files, "labels": [{"misol": r["misol"], "javob": r["javob"]} for r in labels if int(r["sahifa"]) == n]}
            for n, files in sorted(real_pages().items())
        ]
    }


@router.get("/real/{page}/thumb", dependencies=[Depends(require_lab)])
async def real_thumb(page: int):
    files = real_pages().get(page)
    if not files:
        raise HTTPException(404, "Bunday sahifa yo'q")
    img = cv2.imread(str(REAL_DIR / files[0]))
    if img is None:
        raise HTTPException(404, "Surat o'qilmadi")
    s = 360 / max(img.shape[:2])
    small = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else img
    ok, enc = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 75])
    return Response(enc.tobytes(), media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.post("/real", dependencies=[Depends(require_lab)])
async def real_save(body: RealIn):
    entry = _entry(body.read_id)
    clean: list[tuple[str, str]] = []
    for lab in body.labels:
        misol, javob = lab.misol.strip(), lab.javob.strip().replace("−", "-")
        if not ANSWER_RE.match(misol) or not ANSWER_RE.match(javob):
            raise HTTPException(422, f"Misol va javob butun son bo'lishi kerak: {misol!r}, {javob!r}")
        clean.append((misol, javob))
    if len({m for m, _ in clean}) != len(clean):
        raise HTTPException(422, "Bir misol raqami ikki marta kiritilgan")

    async with _real_lock:
        REAL_DIR.mkdir(parents=True, exist_ok=True)
        pages = real_pages()
        if entry.real_file:  # shu surat allaqachon saqlangan: faqat javoblar yangilanadi
            page = int(FILE_RE.match(entry.real_file).group(1))
            name = entry.real_file
        else:
            if body.page is None:
                page = max(pages, default=0) + 1
            elif body.page not in pages:
                raise HTTPException(404, "Bunday sahifa yo'q")
            else:
                page = body.page
            used = {FILE_RE.match(f).group(2) for f in pages.get(page, [])}
            letter = next((c for c in "abcdefghijklmnopqrstuvwxyz" if c not in used), None)
            if letter is None:
                raise HTTPException(409, "Bu sahifada suratlar juda ko'p")
            name = f"{page:02d}_{letter}.jpg"
            raw = entry.raw
            if not raw.startswith(b"\xff\xd8"):  # JPEG emas (PNG/WebP): JPEG qilib saqlanadi
                img = decode_image(raw)
                raw = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tobytes()
            (REAL_DIR / name).write_bytes(raw)
            entry.real_file = name

        # javoblar: shu sahifa uchun misol bo'yicha yangilanadi (oxirgi kiritilgani to'g'ri deb olinadi)
        key = f"{page:02d}"
        rows = read_labels()
        mine = {r["misol"]: r for r in rows if int(r["sahifa"]) == page}
        added = updated = 0
        for misol, javob in clean:
            if misol not in mine:
                rows.append({"sahifa": key, "misol": misol, "javob": javob})
                added += 1
            elif mine[misol]["javob"] != javob:
                mine[misol]["javob"] = javob
                updated += 1
        _write_labels(rows, REAL_DIR)
        total = sum(1 for r in rows if int(r["sahifa"]) == page)
    return {"page": page, "file": name, "added": added, "updated": updated, "labels_on_page": total}
