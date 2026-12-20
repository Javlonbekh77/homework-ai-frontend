"""Daftar katagi / chiziqlarini qo'lyozmadan ajratish.

Rang bo'yicha qat'iy chegara ishlatilmaydi (ko'k ruchka va ko'k katak o'xshash). Buning o'rniga:
  1. Katak qadami 1D FFT bilan topiladi (katak - takrorlanuvchi chiziqlar).
  2. Uzun, ingichka, to'g'ri chiziqlar morfologik ochish bilan topiladi (uzunligi >= N katak).
  3. Chiziq piksellarining "qoralik" darajasi o'lchanadi: siyoh chegarasi undan yuqorida tanlanadi.
     Shunda katak ustidan o'tgan siyoh (1, 4, 7, b, d ning tik chizig'i) saqlanadi.
  4. Siyoh maskasida qolgan uzun to'g'ri chiziqlar (bir necha katak) olib tashlanadi;
     qo'lyozma belgisi bunday uzun bo'lmaydi.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class GridInfo:
    cell_px: float | None  # katak qadami (topilmasa None: oq qog'oz)
    rows_only: bool  # faqat gorizontal chiziqlar (chiziqli daftar)
    line_level: float  # chiziq piksellarining qoralik darajasi (90-persentil)
    ink_level: float  # siyohning qoralik darajasi


def _period(profile: np.ndarray, lo: int, hi: int) -> tuple[float | None, float]:
    """1D profildagi eng kuchli davr (px) va uning kuchi (0..1)."""
    p = profile - profile.mean()
    n = len(p)
    if n < hi * 3:
        return None, 0.0
    spec = np.abs(np.fft.rfft(p * np.hanning(n)))
    freqs = np.fft.rfftfreq(n)
    band = (freqs > 1 / hi) & (freqs < 1 / lo)
    if not band.any():
        return None, 0.0
    i = np.argmax(np.where(band, spec, 0))
    strength = float(spec[i] / (spec[band].sum() + 1e-9))
    # asosiy chastotaning karralisini emas, o'zini olish uchun: yarim chastotada ham kuchli cho'qqi bo'lsa
    f = freqs[i]
    half = np.argmin(np.abs(freqs - f / 2))
    if band[half] and spec[half] > 0.6 * spec[i]:
        f = freqs[half]
    return float(1 / f), strength


def estimate_grid(darkness: np.ndarray) -> tuple[float | None, bool]:
    """Katak qadami. Ustun va qator profillari bo'yicha davr qidiriladi."""
    h, w = darkness.shape
    lo, hi = max(8, min(h, w) // 120), max(30, min(h, w) // 8)
    d = np.minimum(darkness.astype(np.float32), 60)  # siyoh profilni buzmasin
    col_p, col_s = _period(d.mean(0), lo, hi)  # tik chiziqlar
    row_p, row_s = _period(d.mean(1), lo, hi)  # yotiq chiziqlar
    strong = 0.04
    if col_p and row_p and col_s > strong and row_s > strong and abs(col_p - row_p) / max(col_p, row_p) < 0.2:
        return (col_p + row_p) / 2, False
    if row_p and row_s > strong:
        return row_p, (not col_p or col_s <= strong)
    return None, False


def line_mask(binary: np.ndarray, length: int) -> np.ndarray:
    """Kamida `length` px uzun bo'lgan yotiq va tik to'g'ri chiziqlar."""
    length = max(15, int(length))
    horiz = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (length, 1)))
    vert = cv2.morphologyEx(binary, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, length)))
    return cv2.bitwise_or(horiz, vert)


def separate_ink(darkness: np.ndarray, margins: tuple[float, ...], min_cells: float) -> tuple[list[np.ndarray], np.ndarray, GridInfo]:
    """Qoralik xaritasi (0 = qog'oz) -> bir nechta siyoh maskasi varianti (turli chegaralar bilan).

    Qaytadi: (maskalar, chiziqlar maskasi (debug uchun), GridInfo).
    """
    cell, rows_only = estimate_grid(darkness)
    h, w = darkness.shape
    # bo'sh qog'ozdan ajralib turgan hamma narsa (chiziqlar + siyoh)
    paper = float(np.percentile(darkness, 50))
    loose = (darkness > paper + 10).astype(np.uint8) * 255
    length = (cell * min_cells) if cell else max(h, w) * 0.08
    lines = line_mask(loose, length)
    line_vals = darkness[lines > 0]
    line_level = float(np.percentile(line_vals, 90)) if line_vals.size > 200 else paper + 10
    rest = darkness[(loose > 0) & (lines == 0)]
    ink_level = float(np.percentile(rest, 90)) if rest.size > 200 else line_level + 60
    ink_level = max(ink_level, line_level + 20)

    masks = []
    for m in margins:
        t = line_level + m * (ink_level - line_level)
        ink = (darkness > t).astype(np.uint8) * 255
        # siyohda qolgan juda uzun to'g'ri chiziqlar (qalin katak, hoshiya) olib tashlanadi
        ink = cv2.subtract(ink, line_mask(ink, (cell * (min_cells + 1)) if cell else max(h, w) * 0.12))
        ink = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
        ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        masks.append(ink)
    return masks, lines, GridInfo(cell_px=cell, rows_only=rows_only, line_level=round(line_level, 1), ink_level=round(ink_level, 1))
