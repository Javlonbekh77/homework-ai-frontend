"""/api/ai/tutor — repetitor doskasi uchun dars tayyorlash (lokal AI, o'qituvchi kompyuterida).

  POST /api/ai/tutor/lessons        text va/yoki image (+grade, context) -> {id}
  GET  /api/ai/tutor/lessons/{id}   {id, status, problem_text?, scenario?, error?, queue?}

Holatlar: queued → reading (rasm bo'lsa) → solving → drawing → ready | failed.
Ishlar xotirada (24 soat), bittadan bajariladi: model bir vaqtda bitta so'rovni bajaradi.
Rasm diskka yozilmaydi va logga tushmaydi; o'quvchi ismi so'ralmaydi.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass, field

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.ai_check import _read
from app.omr.router import require_lab
from app.services import local_ai

from .pipeline import LessonError, make_lesson

router = APIRouter(prefix="/ai/tutor", tags=["tutor"], dependencies=[Depends(require_lab)])
log = logging.getLogger("tutor")

TTL = 24 * 3600
MAX_WAITING = 20
MAX_TEXT = 1200


@dataclass
class Job:
    id: str
    text: str
    image: bytes | None
    context: str | None
    grade: int | None
    status: str = "queued"
    problem_text: str | None = None
    scenario: dict | None = None
    error: str | None = None
    created: float = field(default_factory=time.time)


_jobs: dict[str, Job] = {}
_queue: asyncio.Queue[str] | None = None
_worker: asyncio.Task | None = None


def _gc() -> None:
    now = time.time()
    for k in [k for k, j in _jobs.items() if now - j.created > TTL]:
        _jobs.pop(k, None)


def _run(job: Job) -> None:
    def stage(s: str, extra: dict) -> None:
        job.status = s
        if extra.get("problem_text"):
            job.problem_text = extra["problem_text"]

    t0 = time.time()
    try:
        problem, sc = make_lesson(job.text, job.image, context=job.context, grade=job.grade, stage=stage)
        job.problem_text = problem
        job.scenario = sc.dump()
        job.status = "ready"
        log.info("tutor: dars tayyor, %d qadam, %.1fs", len(sc.steps), time.time() - t0)
    except LessonError as e:
        job.status, job.error = "failed", str(e)
    except local_ai.VlmUnavailable:
        job.status, job.error = "failed", "Lokal AI ulanmagan: kompyuterda Ollama ishga tushirilmagan"
    except Exception:  # noqa: BLE001 — ishchi to'xtamasligi kerak
        log.exception("tutor: kutilmagan xato")
        job.status, job.error = "failed", "Kutilmagan xato. Qayta urinib ko'ring."
    finally:
        job.image = None  # rasm xotirada ham qolmaydi


async def _loop() -> None:
    assert _queue is not None
    while True:
        jid = await _queue.get()
        job = _jobs.get(jid)
        if job:
            await asyncio.to_thread(_run, job)
        _queue.task_done()


def _ensure_worker() -> asyncio.Queue[str]:
    global _queue, _worker
    if _queue is None:
        _queue = asyncio.Queue()
    if _worker is None or _worker.done():
        _worker = asyncio.create_task(_loop())
    return _queue


@router.post("/lessons")
async def create_lesson(
    text: str = Form(""),
    image: UploadFile | None = File(None),
    grade: int | None = Form(None),
    context: str | None = Form(None),
):
    _gc()
    text = text.strip()[:MAX_TEXT]
    raw = await _read(image) if image is not None else None
    if not text and raw is None:
        raise HTTPException(400, "Masalani yozing yoki rasmini yuboring")
    q = _ensure_worker()
    if q.qsize() >= MAX_WAITING:
        raise HTTPException(429, "Navbat to'la. Birozdan keyin urinib ko'ring")
    job = Job(id=uuid.uuid4().hex[:12], text=text, image=raw, context=(context or "").strip()[:MAX_TEXT] or None,
              grade=grade if grade and 1 <= grade <= 11 else None)
    _jobs[job.id] = job
    await q.put(job.id)
    return {"id": job.id}


@router.get("/lessons/{jid}")
async def get_lesson(jid: str):
    job = _jobs.get(jid)
    if not job:
        raise HTTPException(404, "Dars topilmadi (server qayta ishga tushgan bo'lishi mumkin)")
    waiting = list(_queue._queue) if _queue is not None else []  # type: ignore[attr-defined]
    return {
        "id": job.id,
        "status": job.status,
        **({"problem_text": job.problem_text} if job.problem_text else {}),
        **({"scenario": job.scenario} if job.scenario else {}),
        **({"error": job.error} if job.error else {}),
        **({"queue": waiting.index(jid) + 1} if jid in waiting else {}),
    }
