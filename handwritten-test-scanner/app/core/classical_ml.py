"""classical_ml rejimi: HOG + Hu + tuzilish + proyeksiya xususiyatlari ustida SVM (RBF).

Model scripts/train_classifier.py bilan o'qitiladi va models/classical_svm.pkl ga yoziladi.
Ball: SVC(probability=True) ning Platt usulidagi ehtimolligi. U EMNIST o'qitish to'plamidagi ichki
kross-validatsiyada moslashtirilgan; haqiqiy daftar yozuvida kalibrlanganligi tekshirilmagan.
"""

from __future__ import annotations

import pickle
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.core.features import feature_vector

@dataclass
class ClassicalModel:
    classes: list[str]
    scaler: object  # sklearn StandardScaler
    svm: object  # sklearn SVC (decision_function_shape="ovr")
    meta: dict

    @classmethod
    def load(cls, path: Path) -> "ClassicalModel":
        with open(path, "rb") as f:
            d = pickle.load(f)  # faqat o'zimiz yozgan lokal fayl
        return cls(d["classes"], d["scaler"], d["svm"], d.get("meta", {}))

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as f:
            pickle.dump({"classes": self.classes, "scaler": self.scaler, "svm": self.svm, "meta": self.meta}, f)


def features(chars: list[np.ndarray], aspects: list[float]) -> np.ndarray:
    return np.stack([feature_vector(c, a) for c, a in zip(chars, aspects)])


def class_scores(model: ClassicalModel, chars: list[np.ndarray], aspects: list[float]) -> np.ndarray:
    if not chars:
        return np.zeros((0, len(model.classes)), np.float32)
    X = model.scaler.transform(features(chars, aspects))
    return model.svm.predict_proba(X).astype(np.float32)
