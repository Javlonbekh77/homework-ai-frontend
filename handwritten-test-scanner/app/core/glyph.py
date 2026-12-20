"""Glyph: joylashuv + tanish natijasi. Joylashuv va juftlash modullari faqat shu bilan ishlaydi,
shuning uchun ularni OCR'siz, sun'iy to'rtburchaklar bilan sinash mumkin.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

CLASSES = list("0123456789ABCD")
N_DIGITS = 10


@dataclass
class Glyph:
    id: int
    x0: float
    y0: float
    x1: float
    y1: float
    p: np.ndarray  # 14 sinf bo'yicha taqsimot (yig'indisi 1); kalibrlanmagan
    separator: bool = False  # nuqta, chiziqcha, qavs
    paren: float = 0.0  # ")" ga o'xshashligi 0..1
    split: bool = False
    merged: int = 1
    overwritten: bool = False
    raw_scores: list[tuple[str, float]] = field(default_factory=list)  # tanuvchining xom ballari (nomzodlar)

    @property
    def w(self) -> float:
        return self.x1 - self.x0

    @property
    def h(self) -> float:
        return self.y1 - self.y0

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def box(self) -> tuple[float, float, float, float]:
        return self.x0, self.y0, self.x1, self.y1

    @property
    def p_digit(self) -> float:
        return float(self.p[:N_DIGITS].sum())

    @property
    def p_letter(self) -> float:
        return float(self.p[N_DIGITS:].sum())

    def digit_dist(self) -> np.ndarray:
        d = self.p[:N_DIGITS]
        return d / max(float(d.sum()), 1e-9)

    def letter_dist(self) -> np.ndarray:
        d = self.p[N_DIGITS:]
        return d / max(float(d.sum()), 1e-9)

    def best_digit(self) -> tuple[str, float]:
        d = self.digit_dist()
        i = int(d.argmax())
        return CLASSES[i], float(d[i])

    def best_letter(self) -> tuple[str, float]:
        d = self.letter_dist()
        i = int(d.argmax())
        return CLASSES[N_DIGITS + i], float(d[i])

    def digit_alternatives(self, k: int = 3) -> list[tuple[str, float]]:
        d = self.digit_dist()
        return [(CLASSES[i], round(float(d[i]), 3)) for i in np.argsort(d)[::-1][:k]]

    def letter_alternatives(self, k: int = 3) -> list[tuple[str, float]]:
        d = self.letter_dist()
        return [(CLASSES[N_DIGITS + i], round(float(d[i]), 3)) for i in np.argsort(d)[::-1][:k]]


def onehot(label: str, conf: float = 0.97) -> np.ndarray:
    """Sinov uchun: bitta belgiga katta ehtimollik."""
    p = np.full(len(CLASSES), (1 - conf) / (len(CLASSES) - 1), np.float32)
    p[CLASSES.index(label.upper())] = conf
    return p
