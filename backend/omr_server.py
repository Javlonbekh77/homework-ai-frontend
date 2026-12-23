"""Faqat OMR qismi: alohida, yengil server (Render bepul rejasi uchun: 512 MB, Firebase/bot/torch'siz).

Ishga tushirish:  uvicorn omr_server:app --host 0.0.0.0 --port $PORT
Yo'llar main.py dagi bilan bir xil:
  /api/omr/sheet/read-frame   doirachali blank skaneri
  /api/omr/test/read-frame    jonli test tekshiruvi
  /api/lab/omr/*              sinov laboratoriyasi
  /api/omr/report/*           natija xulosasini Telegram guruhga (OMR_BOT_TOKEN)
  /api/ai/*                   lokal AI (Ollama, Qwen2.5-VL) bilan tekshiruvlar — o'qituvchi kompyuterida
  /api/ai/tutor/*             repetitor doskasi: masaladan animatsiyali dars (lokal AI + SymPy)
  /api/cloud/*                Firebase kirish, sinflar, R2 rasm havolalari (app/cloud)
  /health                     Render tekshiruvi
"""
from __future__ import annotations

import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.ai_check import router as ai_check_router
from app.api.omr_live import router as omr_live_router
from app.api.omr_report import router as omr_report_router
from app.api.omr_sheet import router as omr_sheet_router
from app.omr.router import router as lab_omr_router
from app.tutor.router import router as tutor_router

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="SmartCheck OMR", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    # sayt (Vercel) va mahalliy ishlab chiqish; OMR_CORS bilan o'zgartirish mumkin
    allow_origins=os.getenv("OMR_CORS", "*").split(","),
    allow_methods=["GET", "POST", "OPTIONS"],  # bulut: Authorization sarlavhasi allow_headers="*" bilan o'tadi
    allow_headers=["*"],
)
app.include_router(omr_sheet_router, prefix="/api")
app.include_router(omr_live_router, prefix="/api")
app.include_router(lab_omr_router, prefix="/api")
app.include_router(omr_report_router, prefix="/api")
app.include_router(ai_check_router, prefix="/api")
app.include_router(tutor_router, prefix="/api")
try:  # bulut moduli firebase-admin va boto3 talab qiladi; ular yo'q bo'lsa OMR qismi baribir ishlaydi
    from app.cloud.router import router as cloud_router

    app.include_router(cloud_router, prefix="/api")
    if os.getenv("CLOUD_WORKER") == "1":  # o'qituvchi kompyuteri: topshirilgan ishlarni lokal AI tekshiradi
        from app.cloud import worker

        @app.on_event("startup")
        def _start_worker() -> None:
            worker.start(float(os.getenv("CLOUD_WORKER_INTERVAL", "20")))
except ImportError as exc:  # pragma: no cover
    logging.warning("cloud o'chirildi: %s", exc)


@app.get("/health")
def health() -> dict:
    return {"ok": True}
