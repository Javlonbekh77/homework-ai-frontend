"""Belgi tanish: rejim tanlash va nomzodlar ro'yxati.

Rejimlar:
  strict_algorithm - andozalar + qoidalar (o'qitilgan model yo'q);
  classical_ml     - HOG + SVM.
Ikkalasi ham to'liq lokal. Har bir belgi uchun bir nechta nomzod qaytadi; qaysi biri olinishini
keyinroq kontekst (raqam o'rnimi yoki harf o'rnimi) hal qiladi.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from app.config import SETTINGS
from app.core import classical_ml, template_matching

MODES = ("strict_algorithm", "classical_ml")
BANK_FILE = "template_bank.npz"
SVM_FILE = "classical_svm.pkl"


class ModelMissing(RuntimeError):
    pass


@dataclass
class Candidate:
    character: str
    score: float


@lru_cache(maxsize=2)
def _bank(path: str) -> template_matching.TemplateBank:
    return template_matching.TemplateBank.load(__import__("pathlib").Path(path))


@lru_cache(maxsize=2)
def _svm(path: str) -> classical_ml.ClassicalModel:
    return classical_ml.ClassicalModel.load(__import__("pathlib").Path(path))


def reset_cache() -> None:
    _bank.cache_clear()
    _svm.cache_clear()


def class_scores(chars: list[np.ndarray], aspects: list[float], mode: str) -> tuple[list[str], np.ndarray]:
    if mode not in MODES:
        raise ValueError(f"Noma'lum rejim: {mode} (mumkin: {', '.join(MODES)})")
    if mode == "strict_algorithm":
        p = SETTINGS.models_dir / BANK_FILE
        if not p.exists():
            raise ModelMissing("Andozalar banki yo'q: python scripts/build_template_bank.py")
        bank = _bank(str(p))
        return bank.classes, template_matching.class_scores(bank, chars, aspects)
    p = SETTINGS.models_dir / SVM_FILE
    if not p.exists():
        raise ModelMissing("SVM modeli yo'q: python scripts/train_classifier.py")
    model = _svm(str(p))
    return model.classes, classical_ml.class_scores(model, chars, aspects)


def candidates(classes: list[str], scores: np.ndarray, top: int = 4) -> list[Candidate]:
    order = np.argsort(scores)[::-1][:top]
    return [Candidate(classes[i], round(float(scores[i]), 4)) for i in order]
