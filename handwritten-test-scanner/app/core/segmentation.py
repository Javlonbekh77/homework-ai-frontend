"""Qo'lyozma belgilarini ajratish: bog'langan komponentlar -> shovqinni filtrlash -> uzuq chiziqlarni
birlashtirish -> tegib ketgan belgilarni bo'lish. Hamma masofalar median belgi o'lchamiga nisbatan.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from app.config import SETTINGS, SegmentationConfig
from app.core.normalization import normalize_char


@dataclass
class Component:
    id: int
    x: int
    y: int
    w: int
    h: int
    mask: np.ndarray  # bbox ichidagi siyoh (uint8 0/255)
    merged_from: int = 1  # nechta bo'lak birlashtirildi
    split: bool = False  # tegib ketgan belgidan bo'lingan
    normalized: np.ndarray | None = None
    candidates: list[tuple[str, float]] = field(default_factory=list)

    @property
    def cx(self) -> float:
        return self.x + self.w / 2

    @property
    def cy(self) -> float:
        return self.y + self.h / 2

    @property
    def area(self) -> int:
        return int((self.mask > 0).sum())

    @property
    def box(self) -> tuple[int, int, int, int]:
        return self.x, self.y, self.x + self.w, self.y + self.h

    def contour(self) -> np.ndarray:
        cnts, _ = cv2.findContours(self.mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        return max(cnts, key=cv2.contourArea) if cnts else np.zeros((0, 1, 2), np.int32)


@dataclass
class Segmentation:
    components: list[Component]
    char_height: float  # median belgi balandligi (H)
    char_width: float  # median belgi eni (W)
    noise_removed: int
    merged: int
    splits: int

    @property
    def quality(self) -> float:
        """Segmentatsiya sifati: belgiga o'xshash bo'laklar ulushi (0..1)."""
        if not self.components:
            return 0.0
        H = self.char_height
        good = sum(0.45 * H <= c.h <= 1.8 * H for c in self.components)
        return good / (len(self.components) + 0.3 * self.noise_removed)


def _raw_components(mask: np.ndarray) -> list[Component]:
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    out = []
    for i in range(1, n):
        x, y, w, h, a = (int(v) for v in st[i])
        if a < 6:
            continue
        out.append(Component(i, x, y, w, h, ((lab[y : y + h, x : x + w] == i) * 255).astype(np.uint8)))
    return out


def _weighted_median(values: np.ndarray, weights: np.ndarray) -> float:
    order = np.argsort(values)
    cw = np.cumsum(weights[order])
    return float(values[order][np.searchsorted(cw, cw[-1] / 2)])


def estimate_char_size(comps: list[Component]) -> tuple[float, float]:
    """Belgining odatiy balandligi va eni: maydon^2 bilan vaznli mediana.

    Katak qoldiqlari juda ko'p, lekin har biri kichik; belgilar kam, lekin katta. Oddiy mediana
    qoldiqlarga tushib qoladi, vaznli mediana esa belgilarga.
    """
    if not comps:
        return 0.0, 0.0
    hs = np.array([c.h for c in comps], float)
    ws = np.array([c.w for c in comps], float)
    wt = np.array([c.area for c in comps], float) ** 2
    return _weighted_median(hs, wt), _weighted_median(ws, wt)


def stroke_halfwidth(c: Component) -> float:
    """Chiziqning yarim qalinligi (masofa xaritasi maksimumi). Katak chizig'i qalami ruchkadan ingichka."""
    return float(cv2.distanceTransform(np.pad(c.mask, 1), cv2.DIST_L2, 3).max())


def _merge(a: Component, b: Component, idx: int) -> Component:
    x0, y0 = min(a.x, b.x), min(a.y, b.y)
    x1, y1 = max(a.x + a.w, b.x + b.w), max(a.y + a.h, b.y + b.h)
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    for c in (a, b):
        m[c.y - y0 : c.y - y0 + c.h, c.x - x0 : c.x - x0 + c.w] |= c.mask
    return Component(idx, x0, y0, x1 - x0, y1 - y0, m, merged_from=a.merged_from + b.merged_from)


def merge_strokes(comps: list[Component], H: float, cfg: SegmentationConfig) -> tuple[list[Component], int]:
    """Bitta belgining uzilgan chiziqlarini birlashtirish: eni bo'yicha ustma-ust va tik masofa kichik."""
    comps = sorted(comps, key=lambda c: c.x)
    merged = 0
    changed = True
    while changed:
        changed = False
        for i in range(len(comps)):
            for j in range(i + 1, len(comps)):
                a, b = comps[i], comps[j]
                if b.x > a.x + a.w:
                    break
                ov = min(a.x + a.w, b.x + b.w) - max(a.x, b.x)
                if ov < cfg.merge_x_overlap * min(a.w, b.w):
                    continue
                gap = max(a.y, b.y) - min(a.y + a.h, b.y + b.h)
                total_h = max(a.y + a.h, b.y + b.h) - min(a.y, b.y)
                small = min(a.h, b.h) < 0.75 * H  # kamida bittasi to'liq belgi emas (bo'lak)
                if gap <= cfg.merge_y_gap * H and total_h <= 1.6 * H and small:
                    comps[i] = _merge(a, b, a.id)
                    del comps[j]
                    merged += 1
                    changed = True
                    break
            if changed:
                break
    return comps, merged


def split_touching(c: Component, W: float, H: float, cfg: SegmentationConfig, depth: int = 0) -> list[Component]:
    """Eni balandligidan ancha katta bo'lak -> eng ingichka ustun (vertikal proyeksiya minimumi) bo'yicha bo'lish."""
    wide = c.w >= 1.5 * W or (c.w >= cfg.split_min_aspect * c.h and c.w >= 1.3 * W)
    if depth >= 2 or not wide or c.h < 0.5 * H:
        return [c]
    col = (c.mask > 0).sum(0).astype(float)
    col = np.convolve(col, np.ones(3) / 3, mode="same")
    lo, hi = int(c.w * 0.25), int(c.w * 0.75)
    if hi - lo < 3:
        return [c]
    cut = lo + int(np.argmin(col[lo:hi]))
    if col[cut] > 0.35 * col.max():
        return [c]  # aniq "bo'yin" yo'q: bitta keng belgi bo'lishi mumkin
    parts = []
    for x0, x1 in ((0, cut), (cut, c.w)):
        sub = c.mask[:, x0:x1]
        ys, xs = np.nonzero(sub)
        if len(xs) == 0:
            continue
        y0, y1, xa, xb = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        part = Component(c.id, c.x + x0 + xa, c.y + y0, xb - xa, y1 - y0, sub[y0:y1, xa:xb].copy(), split=True)
        parts.extend(split_touching(part, W, H, cfg, depth + 1))
    return parts or [c]


def segment(mask: np.ndarray, cfg: SegmentationConfig = SETTINGS.segmentation) -> Segmentation:
    raw = _raw_components(mask)
    H, W = estimate_char_size(raw)
    if H == 0:
        return Segmentation([], 0, 0, 0, 0, 0)
    # odatiy ruchka qalinligi: katta bo'laklar bo'yicha
    big = [c for c in raw if c.h >= 0.6 * H]
    pen = float(np.median([stroke_halfwidth(c) for c in big])) if big else 0.0
    kept, noise = [], 0
    for c in raw:
        thin_line = pen > 0 and min(c.w, c.h) <= 0.35 * H and max(c.w, c.h) >= 3 * min(c.w, c.h) and stroke_halfwidth(c) < 0.55 * pen and c.h < 0.6 * H
        if thin_line:  # ingichka to'g'ri bo'lak: katak qoldig'i
            noise += 1
            continue
        tiny = c.h < cfg.noise_min_height * H and c.w < cfg.noise_min_height * H
        too_small = c.area < cfg.noise_min_area * H * H
        line_like = (max(c.w, c.h) > 2.2 * H) and (max(c.w, c.h) / max(1, min(c.w, c.h)) > cfg.line_like_aspect)
        huge = c.h > 3 * H or c.w > 5 * H
        if tiny or too_small or line_like or huge:
            noise += 1
            continue
        kept.append(c)
    kept, merged = merge_strokes(kept, H, cfg)
    out, splits = [], 0
    for c in kept:
        parts = split_touching(c, W, H, cfg)
        splits += len(parts) - 1
        out.extend(parts)
    H, W = estimate_char_size(out)
    for k, c in enumerate(sorted(out, key=lambda c: (c.y, c.x))):
        c.id = k
        c.normalized = normalize_char(c.mask)
    return Segmentation(sorted(out, key=lambda c: c.id), H, W, noise, merged, splits)
