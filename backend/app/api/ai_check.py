"""/api/ai — lokal AI (Qwen2.5-VL, Ollama) bilan tekshiruvlar. Gemini ishlatilmaydi.

Shablonli (doirachali blank) testlar bu yerda emas: ular /api/omr/sheet (OpenCV) orqali.

  GET  /api/ai/status               {ok, model, busy, error?} — lokal AI ishlayaptimi
  POST /api/ai/analyze-source       images[] (+instruction) -> darslik sahifasidan misollar va kalit
  POST /api/ai/test/read            image (+question_count, options) -> qo'lda yozilgan test javoblari
  POST /api/ai/test/key             images[] -> savollar varag'idan kalit (o'qituvchi tasdiqlaydi)
  POST /api/ai/written              image (+key JSON) -> daftardagi yechimlar, masalama-masala
  POST /api/ai/dictation            image + original -> diktant xatolari
  POST /api/ai/jobs                 sinf bo'yicha ko'p rasm -> fon topshirig'i (test yoki nazorat ishi)
  GET  /api/ai/jobs/{id}            topshiriq holati va natijalari (har sahifada ✓/✗ qutilari)
  GET  /api/ai/jobs/{id}/pages/{student}/{n}  sahifa rasmi (belgilar shu ustiga chiziladi)

Himoya lab bilan bir xil: LAB_PASSWORD (o'rnatilgan bo'lsa) `X-Lab-Password` sarlavhasi bilan.
Rasmlar diskka yozilmaydi; topshiriq natijalari xotirada 24 soat turadi.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile

from app.omr.router import require_lab
from app.services import ai_checks, local_ai

router = APIRouter(prefix="/ai", tags=["local-ai"], dependencies=[Depends(require_lab)])
log = logging.getLogger("ai_check")

MAX_BYTES = int(os.getenv("AI_MAX_BYTES", str(8 * 1024 * 1024)))
MAX_FILES = int(os.getenv("AI_MAX_JOB_FILES", "120"))
ALLOWED = {"image/jpeg", "image/png", "image/webp", "application/octet-stream", ""}
JOB_TTL = 24 * 3600


async def _read(upload: UploadFile) -> bytes:
    if (upload.content_type or "") not in ALLOWED:
        raise HTTPException(415, "Faqat JPEG, PNG yoki WebP rasm")
    buf = bytearray()
    while chunk := await upload.read(256 * 1024):
        buf += chunk
        if len(buf) > MAX_BYTES:
            raise HTTPException(413, f"Rasm juda katta (maksimum {MAX_BYTES // (1024 * 1024)} MB)")
    if not buf:
        raise HTTPException(400, "Rasm bo'sh")
    return bytes(buf)


async def _call(fn, *args):
    try:
        return await local_ai.run(fn, *args)
    except local_ai.VlmUnavailable as e:
        raise HTTPException(503, "Lokal AI ulanmagan: kompyuterda Ollama (Qwen2.5-VL) ishga tushirilmagan") from e
    except ValueError as e:
        raise HTTPException(415, str(e)) from e


def _json(raw: str | None, default):
    if not raw:
        return default
    try:
        return json.loads(raw)
    except ValueError as e:
        raise HTTPException(422, "JSON noto'g'ri") from e


def _options(raw: str) -> str:
    opts = "".join(c for c in raw.upper() if c in ai_checks.LETTERS)
    return opts or "ABCD"


# ------------------------------------------------------------------ bitta rasm


@router.get("/status")
async def ai_status():
    st = await asyncio.to_thread(local_ai.status)
    return {**st, "busy": local_ai.busy(), "jobs_running": sum(j["stage"] < 3 for j in _jobs.values())}


@router.post("/analyze-source")
async def analyze_source(images: list[UploadFile] = File(...), instruction: str = Form("")):
    if not 1 <= len(images) <= 10:
        raise HTTPException(400, "1–10 ta sahifa yuboring")
    raws = [await _read(i) for i in images]
    return await _call(ai_checks.analyze_source, raws, instruction[:300])


@router.post("/test/read")
async def test_read(image: UploadFile = File(...), question_count: int | None = Form(None), options: str = Form("ABCD"),
                    answer_key: str | None = Form(None)):
    raw = await _read(image)
    res = await _call(ai_checks.read_test_answers, raw, question_count, _options(options))
    key = _json(answer_key, None)
    if key:
        res["grade"] = ai_checks.grade_test(res["answers"], {str(k): str(v).upper() for k, v in key.items()}, question_count)
    return res


@router.post("/test/key")
async def test_key(images: list[UploadFile] = File(...), question_count: int | None = Form(None), options: str = Form("ABCD")):
    raws = [await _read(i) for i in images[:5]]
    return await _call(ai_checks.solve_test_key, raws, question_count, _options(options))


@router.post("/written")
async def written(image: UploadFile = File(...), key: str | None = Form(None)):
    raw = await _read(image)
    return await _call(ai_checks.check_written, raw, _json(key, None))


@router.post("/dictation")
async def dictation(image: UploadFile = File(...), original: str = Form(...)):
    if len(original.strip()) < 5:
        raise HTTPException(400, "Diktant matni juda qisqa")
    raw = await _read(image)
    return await _call(ai_checks.check_dictation, raw, original.strip())


# ------------------------------------------------------------------ fon topshiriqlari (sinf bo'yicha)

_jobs: dict[str, dict] = {}


def _cleanup() -> None:
    now = time.time()
    for jid in [k for k, j in _jobs.items() if now - j["created"] > JOB_TTL]:
        _jobs.pop(jid, None)


def _public(job: dict) -> dict:
    done = job["done"]
    left = job["total"] - done
    per = (time.time() - job["started"]) / done if done else 25.0
    return {
        "id": job["id"], "title": job["title"], "class_name": job["class_name"], "kind": job["kind"],
        "done": done, "total": job["total"], "stage": job["stage"],
        "eta_minutes": max(0, round(left * per / 60)) if job["stage"] < 3 else 0,
        "started_at": job["started_at"], "error": job.get("error"),
    }


def _annotate(job: dict, sid: str, raws: list[bytes], page_labels: list[list[str]], status: dict[str, str], what: str) -> list[dict]:
    """Har sahifada misol/savol raqami joyini topib, ✓/✗ belgilari uchun qutilar (0..1). Rasm xotirada saqlanadi."""
    pages = []
    for i, (raw, labels) in enumerate(zip(raws, page_labels)):
        labels = [lab for lab in dict.fromkeys(labels) if lab in status]
        boxes: dict[str, dict] = {}
        try:
            if job["annotate"] and labels:
                boxes, small = ai_checks.locate_labels(raw, labels, what)
            else:
                small = local_ai.shrink(raw)
        except local_ai.VlmUnavailable:
            raise
        except Exception:  # joy topilmasa ham natija qoladi, faqat belgisiz
            log.exception("job %s: locate failed", job["id"])
            small = local_ai.shrink(raw)
        job["images"][f"{sid}/{i}"] = small
        pages.append({"index": i, "marks": [{"label": lab, **b, "status": status[lab]} for lab, b in boxes.items()]})
    return pages


def _student_result(job: dict, st: dict, raws: list[bytes]) -> dict:
    """Bitta o'quvchi (bir nechta sahifa bo'lishi mumkin)."""
    kind = job["kind"]
    if kind == "test":
        answers: dict[str, str | None] = {}
        page_labels: list[list[str]] = []
        for raw in raws:
            r = ai_checks.read_test_answers(raw, job["question_count"], job["options"])
            page_labels.append([q for q, a in r["answers"].items() if a])
            for q, a in r["answers"].items():
                if q in answers and answers[q] != a:
                    answers[q] = None
                else:
                    answers.setdefault(q, a)
        g = ai_checks.grade_test(answers, job["key"], job["question_count"])
        status = {str(row["question"]): row["status"] for row in g["rows"]}
        pages = _annotate(job, st["id"], raws, page_labels, status, "Answers")
        return {"student_id": st["id"], "student_name": st["name"], "score": g["score"], "correct": g["correct"],
                "total": g["total"], "uncertain": g["uncertain"], "percent": g["percent"], "detail": g["rows"], "pages": pages}
    problems: list[dict] = []
    page_labels = []
    for raw in raws:
        found = ai_checks.check_written(raw, job["key_problems"] or None)["problems"]
        page_labels.append([str(p["problem_number"]) for p in found if p["status"] != "missing"])
        problems += found
    if job["key_problems"]:  # bir nechta sahifa: har masala uchun eng yaxshi (topilgan) natija
        best: dict[str, dict] = {}
        rank = {"correct": 3, "incorrect": 2, "uncertain": 1, "missing": 0}
        for p in problems:
            cur = best.get(p["problem_number"])
            if cur is None or rank[p["status"]] > rank[cur["status"]]:
                best[p["problem_number"]] = p
        problems = list(best.values())
    total = len(problems)
    correct = sum(p["status"] == "correct" for p in problems)
    pct = round(correct * 100 / total, 1) if total else 0.0
    status = {str(p["problem_number"]): p["status"] for p in problems}
    pages = _annotate(job, st["id"], raws, page_labels, status, "Problems")
    return {"student_id": st["id"], "student_name": st["name"], "score": ai_checks.grade_from_percent(pct) if total else 2,
            "correct": correct, "total": total, "uncertain": sum(p["status"] == "uncertain" for p in problems),
            "percent": pct, "detail": problems, "pages": pages}


async def _run_job(job: dict, files: dict[str, list[bytes]]) -> None:
    job["stage"] = 1
    for st in job["students"]:
        raws = files.pop(st["id"], [])
        try:
            res = await local_ai.run(_student_result, {**job, **st.get("own", {})}, st, raws)
        except local_ai.VlmUnavailable as e:
            job.update(stage=3, error="Lokal AI ulanmagan: kompyuterda Ollama ishga tushirilmagan")
            log.warning("job %s: %s", job["id"], e)
            return
        except Exception as e:  # bitta rasm buzuq bo'lsa ham qolganlari davom etadi
            log.exception("job %s student %s", job["id"], st["id"])
            res = {"student_id": st["id"], "student_name": st["name"], "score": 2, "correct": 0, "total": 0,
                   "uncertain": 1, "percent": 0, "detail": [], "error": str(e)[:200]}
        job["results"].append(res)
        job["done"] += 1
        job["stage"] = 2
    job["stage"] = 3


def _key_fields(kind: str, key) -> dict:
    return {"key": {str(k): str(v).upper() for k, v in key.items()} if kind == "test" and isinstance(key, dict) else {},
            "key_problems": key if kind == "control" and isinstance(key, list) else []}


@router.post("/jobs")
async def create_job(
    request: Request,
    files: list[UploadFile] = File(...),
    kind: Literal["test", "control"] = Form(...),
    title: str = Form("Tekshiruv"),
    class_name: str = Form(""),
    students: str = Form(..., description='[{"id","name","files":n,"key"?}] — files tartibida'),
    answer_key: str | None = Form(None, description='test: {"1":"A"}; nazorat: [{problem_number, correct_answer}]'),
    question_count: int | None = Form(None),
    options: str = Form("ABCD"),
    annotate: bool = Form(True, description="rasm ustida ✓/✗ uchun misol joylarini topish (+5–30 s/sahifa)"),
):
    _cleanup()
    sts = _json(students, [])
    if not isinstance(sts, list) or not sts:
        raise HTTPException(422, "O'quvchilar ro'yxati bo'sh")
    if len(files) > MAX_FILES or len(files) != sum(int(s.get("files", 0)) for s in sts):
        raise HTTPException(422, "Rasmlar soni o'quvchilar ro'yxatiga mos emas")
    key = _json(answer_key, None)
    # variantli test: har o'quvchining o'z kaliti bo'lishi mumkin (students[].key)
    if kind == "test" and not (isinstance(key, dict) and key):
        raise HTTPException(422, "Test uchun javob kaliti kerak")
    by_student: dict[str, list[bytes]] = {}
    it = iter(files)
    clean = []
    for s in sts:
        sid, n = str(s.get("id")), int(s.get("files", 0))
        if n <= 0:
            continue
        by_student[sid] = [await _read(next(it)) for _ in range(n)]
        clean.append({"id": sid, "name": str(s.get("name") or sid)[:80], "own": _key_fields(kind, s["key"]) if s.get("key") else {}})
    now = time.time()
    job = {
        "id": f"ai-{uuid.uuid4().hex[:12]}", "kind": kind, "title": title[:120], "class_name": class_name[:40],
        "students": clean, "total": len(clean), "done": 0, "stage": 0, "results": [],
        **_key_fields(kind, key),
        "question_count": question_count, "options": _options(options), "annotate": annotate, "images": {},
        "created": now, "started": now, "started_at": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(now)),
    }
    _jobs[job["id"]] = job
    asyncio.create_task(_run_job(job, by_student))
    return _public(job)


@router.get("/jobs/{job_id}")
async def get_job(job_id: str):
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Topshiriq topilmadi (server qayta ishga tushgan bo'lishi mumkin)")
    return {**_public(job), "results": sorted(job["results"], key=lambda r: r["student_name"])}


@router.get("/jobs/{job_id}/pages/{student_id}/{index}")
async def job_page(job_id: str, student_id: str, index: int):
    """O'quvchi sahifasi (model ko'rgan o'lchamda) — belgilar shu rasm ustiga qo'yiladi."""
    img = _jobs.get(job_id, {}).get("images", {}).get(f"{student_id}/{index}")
    if img is None:
        raise HTTPException(404, "Rasm topilmadi")
    return Response(img, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})
