"""3-sahifa: "raqam + harf" juftliklarini ajratish. Qator -> ustun (katta bo'shliq) -> oxirgi belgi = harf."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from segment import Glyph, glyphs, rows


@dataclass
class Pair:
    row: int
    col: int
    digits: list[Glyph]
    letter: Glyph | None


def split_cells(r: list[Glyph], n_cols: int, col_x: list[float]) -> list[list[Glyph]]:
    """Qatordagi belgilarni ustunlarga: har bir belgi eng yaqin ustun boshiga (chapdan) biriktiriladi."""
    cells: list[list[Glyph]] = [[] for _ in range(n_cols)]
    for g in r:
        k = int(np.argmin([abs(g.x - x) if g.x >= x - 30 else 1e9 for x in col_x]))
        # ustun boshidan o'ngdagi eng yaqin boshlanish
        cands = [i for i, x in enumerate(col_x) if g.x >= x - 30]
        k = max(cands) if cands else 0
        cells[k].append(g)
    return cells


def column_starts(rs: list[list[Glyph]], W: int, n_cols: int) -> list[float]:
    """Har qatordagi birinchi belgilardan keyin katta bo'shliqdan keyingi belgilar x lari -> k-means 1D."""
    starts = []
    for r in rs:
        med_w = float(np.median([g.w for g in r]))
        prev = None
        for g in r:
            if prev is None or g.x - (prev.x + prev.w) > 2.5 * med_w:
                starts.append(g.x)
            prev = g
    starts = np.sort(np.array(starts, float))
    # oddiy 1D klasterlash: katta bo'shliqlar bo'yicha
    gaps = np.diff(starts)
    cut = np.sort(np.argsort(gaps)[-(n_cols - 1):]) if len(starts) > n_cols else []
    groups = np.split(starts, np.array(cut) + 1)
    return [float(np.min(g)) for g in groups]


def page_pairs(bgr: np.ndarray, n_cols: int = 4) -> list[Pair]:
    H, W = bgr.shape[:2]
    gs = [g for g in glyphs(bgr) if g.cx > W * 0.12]  # chap hoshiyadan o'ngda
    rs = [r for r in rows(gs) if len(r) >= 4]
    cols = column_starts(rs, W, n_cols)
    out = []
    for ri, r in enumerate(rs):
        for ci, cell in enumerate(split_cells(r, n_cols, cols)):
            if not cell:
                continue
            cell = sorted(cell, key=lambda g: g.x)
            out.append(Pair(ri, ci, cell[:-1], cell[-1]))
    return out


def split_wide(g: Glyph, ratio: float = 1.05, depth: float = 0.3) -> list[Glyph]:
    """Eni bo'yidan katta bo'lak (tegib turgan belgilar) -> ustun proyeksiyasining minimumlaridan bo'linadi."""
    if g.w <= ratio * g.h:
        return [g]
    n = max(2, int(round(g.w / (0.62 * g.h))))
    prof = (g.mask > 0).sum(axis=0).astype(np.float32)
    prof = np.convolve(prof, np.ones(3) / 3, mode="same")
    cuts = []
    for k in range(1, n):
        c = g.w * k / n
        lo, hi = int(max(1, c - g.w / n * 0.4)), int(min(g.w - 1, c + g.w / n * 0.4))
        if hi <= lo:
            continue
        c = lo + int(np.argmin(prof[lo:hi]))
        # faqat ingichka tutashuv: minimum ustun balandligi eng baland ustunning `depth` qismidan kichik
        if prof[c] <= depth * prof.max():
            cuts.append(c)
    parts, x0 = [], 0
    for c in cuts + [g.w]:
        sub = g.mask[:, x0:c]
        ys = np.nonzero(sub.any(axis=1))[0]
        if c - x0 >= 3 and len(ys):
            parts.append(Glyph(g.x + x0, g.y + int(ys[0]), c - x0, int(ys[-1] - ys[0] + 1), sub[ys[0] : ys[-1] + 1].copy()))
        x0 = c
    return parts or [g]


def page_pairs_split(bgr: np.ndarray, n_cols: int = 4) -> list[Pair]:
    out = []
    for p in page_pairs(bgr, n_cols):
        parts = []
        items = sorted(p.digits + ([p.letter] if p.letter else []), key=lambda g: g.x)
        for i, g in enumerate(items):
            # oxirgi bo'lak (harf) faqat juda keng bo'lsa bo'linadi ("1a", "9c" tegib qolgan)
            parts.extend(split_wide(g, ratio=1.35, depth=0.3) if i == len(items) - 1 else split_wide(g, ratio=1.0, depth=0.6))
        out.append(Pair(p.row, p.col, parts[:-1], parts[-1]))
    return out
