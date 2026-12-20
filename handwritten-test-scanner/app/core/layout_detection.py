"""Ustun va qatorlarni aniqlash (ixtiyoriy). Juftlash bunga bog'liq emas: bu faqat hisobot va
"ketma-ketlik g'alati" degan kuchsiz ogohlantirish uchun.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass
class Layout:
    columns: list[list[int]]  # har ustundagi juftlik indekslari (yuqoridan pastga)
    rows: list[list[int]]

    @property
    def summary(self) -> dict:
        return {"columns": len(self.columns), "rows": len(self.rows),
                "column_sizes": [len(c) for c in self.columns], "row_sizes": [len(r) for r in self.rows]}


def _cluster_1d(values: np.ndarray, gap: float) -> list[list[int]]:
    if len(values) == 0:
        return []
    order = np.argsort(values)
    groups, cur = [], [int(order[0])]
    for a, b in zip(order, order[1:]):
        if values[b] - values[a] > gap:
            groups.append(cur)
            cur = []
        cur.append(int(b))
    groups.append(cur)
    return groups


def detect(boxes: list[tuple[float, float, float, float]], H: float) -> Layout:
    """boxes: juftliklarning [x0, y0, x1, y1] ramkalari."""
    if not boxes:
        return Layout([], [])
    b = np.array(boxes, float)
    cols = _cluster_1d(b[:, 0], 1.2 * H)
    rows = _cluster_1d((b[:, 1] + b[:, 3]) / 2, 0.6 * H)
    cols = [sorted(c, key=lambda i: b[i, 1]) for c in sorted(cols, key=lambda c: b[c, 0].mean())]
    rows = [sorted(r, key=lambda i: b[i, 0]) for r in sorted(rows, key=lambda r: b[r, 1].mean())]
    return Layout(cols, rows)


def sequence_anomalies(layout: Layout, numbers: list[int | None]) -> set[int]:
    """Ustun ichida qo'shnilari n-1 va n+1 bo'lgan, lekin o'zi boshqa son bo'lgan juftlik (kuchsiz signal,
    hech narsa avtomatik o'zgartirilmaydi)."""
    odd = set()
    for col in layout.columns:
        for k in range(1, len(col) - 1):
            a, m, c = numbers[col[k - 1]], numbers[col[k]], numbers[col[k + 1]]
            if a is not None and c is not None and c - a == 2 and m != a + 1:
                odd.add(col[k])
    return odd
