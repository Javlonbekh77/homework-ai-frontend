"""Belgi xususiyatlari: HOG, Hu momentlari, geometrik va tuzilish belgilari.

Hammasi normalizatsiyalangan 32x32 kesmadan (normalization.normalize_char) va kerak bo'lsa asl
kesma nisbatidan hisoblanadi.
"""

from __future__ import annotations

from dataclasses import dataclass
import cv2
import numpy as np
from skimage.feature import hog as sk_hog
from skimage.morphology import skeletonize


def hog(norm: np.ndarray) -> np.ndarray:
    """HOG: 32x32, 8x8 katak, 2x2 blok, 9 yo'nalish -> 3*3*4*9 = 324 o'lcham."""
    return sk_hog(np.clip(norm, 0, 1), orientations=9, pixels_per_cell=(8, 8), cells_per_block=(2, 2),
                  block_norm="L2-Hys", feature_vector=True).astype(np.float32)


def hu_moments(norm: np.ndarray) -> np.ndarray:
    hu = cv2.HuMoments(cv2.moments((norm > 0.3).astype(np.uint8), binaryImage=True)).ravel()
    return (-np.sign(hu) * np.log10(np.abs(hu) + 1e-30)).astype(np.float32)


@dataclass
class Structure:
    loops: int  # yopiq halqalar soni (0: c, 1, 2, 3, 5, 7; 1: a, b, d, 0, 4, 6, 9; 2: 8, B)
    loop_cy: float  # eng katta halqa markazi, balandlikka nisbatan (0 tepa, 1 past)
    loop_cx: float
    loop_area: float  # eng katta halqa maydoni / bbox maydoni
    aspect: float  # asl balandlik / eni (normalizatsiyadan oldin)
    endpoints: int  # skelet uchlari soni
    stem_side: float  # tepadagi 30% siyohning gorizontal markazi (-1 chap .. +1 o'ng), b/d farqi
    top_span: float  # tepadagi siyohning eni ulushi
    gap_right: float  # o'ng tomondagi ochiqlik (c va noto'liq 0 farqi)

    def vector(self) -> np.ndarray:
        return np.array([min(self.loops, 2) / 2, self.loop_cy, self.loop_cx, self.loop_area, min(self.aspect, 4) / 4,
                         min(self.endpoints, 6) / 6, self.stem_side, self.top_span, self.gap_right], np.float32)


def structure(norm: np.ndarray, aspect: float) -> Structure:
    b = (norm > 0.3).astype(np.uint8)
    padded = np.pad(b, 2)
    closed = cv2.morphologyEx(padded, cv2.MORPH_CLOSE, np.ones((2, 2), np.uint8))
    cnts, hier = cv2.findContours(closed, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    ys, xs = np.nonzero(b)
    if len(xs) == 0:
        return Structure(0, 0.5, 0.5, 0.0, aspect, 0, 0.0, 0.0, 0.0)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    bw, bh = max(1, x1 - x0), max(1, y1 - y0)
    holes = [c for i, c in enumerate(cnts) if hier is not None and hier[0][i][3] != -1 and cv2.contourArea(c) >= 4]
    loop_cy = loop_cx = 0.5
    loop_area = 0.0
    if holes:
        big = max(holes, key=cv2.contourArea)
        m = cv2.moments(big)
        if m["m00"] > 0:
            loop_cx = (m["m10"] / m["m00"] - 2 - x0) / bw
            loop_cy = (m["m01"] / m["m00"] - 2 - y0) / bh
        loop_area = cv2.contourArea(big) / (bw * bh)
    sk = skeletonize(b > 0).astype(np.uint8)
    nb = cv2.filter2D(sk, -1, np.ones((3, 3), np.float32), borderType=cv2.BORDER_CONSTANT)
    endpoints = int(((sk == 1) & (nb == 2)).sum())
    top = b[y0 : y0 + max(1, int(bh * 0.3)), x0:x1]
    ty, tx = np.nonzero(top)
    if len(tx):
        center = (np.percentile(tx, 5) + np.percentile(tx, 95)) / 2 / bw
        span = (np.percentile(tx, 95) - np.percentile(tx, 5) + 1) / bw
    else:
        center, span = 0.5, 0.0
    # o'ng yarmining o'rtasida siyoh yo'qligi: "c" ochiq, "0" yopiq
    mid = b[y0 + bh // 3 : y0 + 2 * bh // 3, x0 + bw // 2 : x1]
    gap_right = 1.0 - float((mid.sum(1) > 0).mean()) if mid.size else 0.0
    return Structure(len(holes), float(loop_cy), float(loop_cx), float(loop_area), aspect, endpoints,
                     float(center * 2 - 1), float(span), gap_right)


def projections(norm: np.ndarray, bins: int = 8) -> np.ndarray:
    b = norm > 0.3
    h = b.mean(1).reshape(bins, -1).mean(1)
    v = b.mean(0).reshape(bins, -1).mean(1)
    return np.concatenate([h, v]).astype(np.float32)


def feature_vector(norm: np.ndarray, aspect: float) -> np.ndarray:
    """classical_ml uchun: HOG (324) + Hu (7, masshtablangan) + tuzilish (9) + proyeksiyalar (12)."""
    return np.concatenate([hog(norm), hu_moments(norm) / 10, structure(norm, aspect).vector(), projections(norm)])
