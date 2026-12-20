"""Raqam (va minus) tanish: ONNX CNN modeli + MNIST uslubidagi normalizatsiya.

Bu modul torch'ga bog'liq emas: backend faqat numpy, opencv va onnxruntime bilan ishlaydi.
Model `training/train_digits.py` bilan o'qitiladi va `models/digits.onnx` ga yoziladi.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

# Sinflar: 0..9 raqamlar, 10 — minus
CLASSES = [str(d) for d in range(10)] + ["-"]
MINUS = 10
SIZE = 28  # MNIST formati
BOX = 20  # glif 20x20 ichiga sig'diriladi, atrofi bo'sh (MNIST kabi)

MODEL_PATH = Path(__file__).parent / "models" / "digits.onnx"


def normalize(crop: np.ndarray) -> np.ndarray | None:
    """Qora fonda oq siyoh (siyoh > 0) kesmani 28x28 float32 [0..1] ga keltiradi.

    MNIST bilan bir xil: eng uzun tomoni 20 px, massa markazi bo'yicha 28x28 markazida.
    O'qitishda ham, o'qishda ham aynan shu funksiya ishlatiladi.
    """
    ys, xs = np.nonzero(crop > 40)
    if len(xs) == 0:
        return None
    crop = crop[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1].astype(np.float32)
    h, w = crop.shape
    scale = BOX / max(h, w)
    nh, nw = max(1, round(h * scale)), max(1, round(w * scale))
    small = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA)
    out = np.zeros((SIZE, SIZE), np.float32)
    # massa markazi bo'yicha joylash
    m = small.sum()
    cy, cx = ((np.indices(small.shape) * small).reshape(2, -1).sum(1) / m) if m > 0 else (nh / 2, nw / 2)
    oy = int(round(SIZE / 2 - cy))
    ox = int(round(SIZE / 2 - cx))
    oy = min(max(oy, 0), SIZE - nh)
    ox = min(max(ox, 0), SIZE - nw)
    out[oy : oy + nh, ox : ox + nw] = small
    mx = out.max()
    return out / mx if mx > 0 else None


class DigitModel:
    """onnxruntime orqali ishlaydigan kichik CNN. predict_proba(batch[N,28,28]) -> [N,11]."""

    def __init__(self, path: Path | str = MODEL_PATH):
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        self.session = ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])
        self.input = self.session.get_inputs()[0].name

    def predict_proba(self, batch: np.ndarray) -> np.ndarray:
        x = batch.reshape(-1, 1, SIZE, SIZE).astype(np.float32)
        logits = self.session.run(None, {self.input: x})[0]
        logits -= logits.max(axis=1, keepdims=True)
        e = np.exp(logits)
        return e / e.sum(axis=1, keepdims=True)


@lru_cache(maxsize=1)
def default_model() -> DigitModel:
    return DigitModel()
