"""FastAPI ilovasi: python -m uvicorn app.main:app --reload"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api import answer_keys, grading, recognition, scans
from app.config import ROOT, SETTINGS
from app.core.recognition import MODES

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

app = FastAPI(title="Handwritten Test Scanner", version="0.1.0",
              description="Qo'lyozma test javoblarini lokal tanish (tashqi AI/OCR xizmatlarisiz)")
app.include_router(recognition.router)
app.include_router(scans.router)
app.include_router(answer_keys.router)
app.include_router(grading.router)


@app.get("/api/health")
def health() -> dict:
    models = {m: (SETTINGS.models_dir / f).exists() for m, f in (("strict_algorithm", "template_bank.npz"), ("classical_ml", "classical_svm.pkl"))}
    return {"ok": True, "modes": list(MODES), "models_ready": models, "default_mode": SETTINGS.default_mode}


app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
