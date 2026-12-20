"""a/b/c/d harfini aniqlash.

Ikki usul:
  * "cnn"   - EMNIST (NIST'ning ochiq qo'lyozma harflar to'plami) kichik harflarida o'qitilgan CNN,
              models/letters.onnx (training/train_letters.py). Bor bo'lsa shu ishlatiladi.
  * "rules" - test_reader_v1 shakl qoidalari (teshik, tik chiziq chapda/o'ngda), 3 ta maskada ovoz.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from . import test_reader_v1 as tr
from .digits import normalize

LETTERS = "abcd"
MODEL_PATH = Path(__file__).parent / "models" / "letters.onnx"


@lru_cache(maxsize=1)
def _model():
    if not MODEL_PATH.exists():
        return None
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    sess = ort.InferenceSession(str(MODEL_PATH), opts, providers=["CPUExecutionProvider"])
    return sess, sess.get_inputs()[0].name


def by_rules(comp: dict, masks: list[np.ndarray], x_height: float) -> tuple[str, float, dict[str, float]]:
    x, y, w, h = comp["x"], comp["y"], comp["w"], comp["h"]
    votes = []
    for mk in masks:
        sub = mk[y : y + h, x : x + w]
        n, lab, st, _ = cv2.connectedComponentsWithStats(sub)
        if n <= 1:
            continue
        big = 1 + int(np.argmax(st[1:, 4]))
        votes.append(tr.classify(tr.letter_features(dict(comp, mask=(lab == big).astype(np.uint8) * 255), x_height)))
    if not votes:
        votes = [tr.classify(tr.letter_features(comp, x_height))]
    chars = [v[0] for v in votes]
    ch = max(set(chars), key=chars.count)
    conf = float(np.mean([v[1] for v in votes if v[0] == ch])) * chars.count(ch) / len(votes)
    return ch, round(conf, 2), {c: round(chars.count(c) / len(votes), 2) for c in LETTERS}


def by_cnn(comp: dict) -> tuple[str, float, dict[str, float]] | None:
    m = _model()
    if m is None:
        return None
    sess, name = m
    x = normalize(comp["mask"])
    if x is None:
        return None
    logits = sess.run(None, {name: x.reshape(1, 1, 28, 28).astype(np.float32)})[0][0]
    p = np.exp(logits - logits.max())
    p /= p.sum()
    i = int(p.argmax())
    return LETTERS[i], round(float(p[i]), 3), {c: round(float(v), 3) for c, v in zip(LETTERS, p)}


def classify_letter(comp: dict, masks: list[np.ndarray], x_height: float) -> tuple[str, float, dict[str, float], str]:
    r = by_cnn(comp)
    if r is not None:
        return (*r, "cnn")
    return (*by_rules(comp, masks, x_height), "rules")
