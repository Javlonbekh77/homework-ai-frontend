"""strict_algorithm rejimi: o'qitilgan klassifikator yo'q, faqat andozalar va qoidalar.

Har bir sinf uchun andozalar banki (haqiqiy qo'lyozma namunalari: EMNIST + tasdiqlangan foydalanuvchi namunalari).
Belgi har bir sinfga uchta mustaqil o'lchov bilan solishtiriladi:
  * piksel o'xshashligi: nol-o'rtachali korrelyatsiya, eng yaxshi 3 ta andoza o'rtachasi;
  * HOG o'xshashligi: kosinus, eng yaxshi 3 ta andoza o'rtachasi;
  * tuzilish: halqalar soni va joyi, nisbat, skelet uchlari, tepadagi siyoh tomoni - sinf statistikasidan
    og'ish (z-ball) orqali.
Ball = vaznli yig'indi. Bu o'xshashlik balli, kalibrlangan ehtimollik emas.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.core.features import hog, structure

W_PIXEL, W_HOG, W_STRUCT = 0.35, 0.45, 0.20
TOP_K = 3


@dataclass
class TemplateBank:
    classes: list[str]
    images: np.ndarray  # (N, 32, 32) float32
    labels: np.ndarray  # (N,) sinf indeksi
    hogs: np.ndarray  # (N, 324), L2 normallashtirilgan
    struct_mean: np.ndarray  # (C, S)
    struct_std: np.ndarray  # (C, S)

    @classmethod
    def load(cls, path: Path) -> "TemplateBank":
        d = np.load(path, allow_pickle=False)
        return cls(list(d["classes"]), d["images"], d["labels"], d["hogs"], d["struct_mean"], d["struct_std"])

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(path, classes=np.array(self.classes), images=self.images, labels=self.labels,
                            hogs=self.hogs, struct_mean=self.struct_mean, struct_std=self.struct_std)

    def __post_init__(self) -> None:
        flat = self.images.reshape(len(self.images), -1)
        flat = flat - flat.mean(1, keepdims=True)
        self._pix = flat / (np.linalg.norm(flat, axis=1, keepdims=True) + 1e-6)


def _unit(v: np.ndarray) -> np.ndarray:
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-6)


def _top_k_per_class(sims: np.ndarray, labels: np.ndarray, n_classes: int) -> np.ndarray:
    out = np.zeros((sims.shape[0], n_classes), np.float32)
    for c in range(n_classes):
        s = sims[:, labels == c]
        k = min(TOP_K, s.shape[1])
        out[:, c] = np.sort(s, axis=1)[:, -k:].mean(1) if k else 0
    return out


def class_scores(bank: TemplateBank, chars: list[np.ndarray], aspects: list[float]) -> np.ndarray:
    """(n, C) o'xshashlik ballari, 0..1."""
    if not chars:
        return np.zeros((0, len(bank.classes)), np.float32)
    C = len(bank.classes)
    flat = np.stack([c.ravel() for c in chars])
    flat = flat - flat.mean(1, keepdims=True)
    flat = flat / (np.linalg.norm(flat, axis=1, keepdims=True) + 1e-6)
    pix = _top_k_per_class(flat @ bank._pix.T, bank.labels, C).clip(0, 1)
    hq = _unit(np.stack([hog(c) for c in chars]))
    hg = _top_k_per_class(hq @ bank.hogs.T, bank.labels, C).clip(0, 1)
    sv = np.stack([structure(c, a).vector() for c, a in zip(chars, aspects)])
    z = (sv[:, None, :] - bank.struct_mean[None]) / bank.struct_std[None]
    st = np.exp(-0.5 * np.mean(np.minimum(z**2, 9), axis=2))
    return (W_PIXEL * pix + W_HOG * hg + W_STRUCT * st).astype(np.float32)
