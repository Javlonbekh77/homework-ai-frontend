"""Katakli daftar suratidan qo'lda yozilgan belgilarni ajratish (eksperiment, mahsulot kodi emas).

Qadamlar:
  1. yorug'likni tekislash: rasm / katta median fon;
  2. siyoh niqobi: qoralik + rang (siyoh to'q ko'k/binafsha; katak chiziqlari och, hoshiya qizil);
  3. uzun gorizontal/vertikal chiziqlarni (katak, hoshiya) olib tashlash;
  4. bog'langan komponentlar -> belgilar; kichik nuqtalarni tashlash, yaqin bo'laklarni (masalan "4", "7" tepa chizig'i) birlashtirish.
"""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class Glyph:
    x: int
    y: int
    w: int
    h: int
    mask: np.ndarray  # siyoh niqobi (0/255), ramka ichida

    @property
    def cx(self) -> float:
        return self.x + self.w / 2

    @property
    def cy(self) -> float:
        return self.y + self.h / 2


def ink_mask(bgr: np.ndarray) -> np.ndarray:
    img = bgr.astype(np.float32)
    k = max(31, (min(img.shape[:2]) // 12) | 1)
    bg = cv2.medianBlur(bgr, k).astype(np.float32) + 1.0
    flat = np.clip(img / bg, 0, 1.2)  # 1 = qog'oz
    b, g, r = flat[..., 0], flat[..., 1], flat[..., 2]
    dark = 1.0 - (b + g + r) / 3.0
    # siyoh (ko'k/binafsha ruchka): yashil kanal ko'k va qizildan ancha past.
    # katak chiziqlari yashilroq-kulrang, qizil hoshiyada esa ko'k past — ikkalasi ham tushib qoladi.
    purple = 1.0 - g / ((b + r) / 2.0 + 1e-3)
    blueish = b > r * 0.85
    strong = ((purple > 0.12) & (dark > 0.10) & blueish).astype(np.uint8)
    strong = cv2.morphologyEx(strong, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    # kuchsiz: rangi aniq bo'lmasa ham qorong'i (JPEG ingichka chiziq rangini xiralashtiradi),
    # lekin sof kulrang-yashil katak emas
    weak = (((dark > 0.13) & (purple > 0.02)) | ((purple > 0.07) & (dark > 0.05))).astype(np.uint8)
    weak = cv2.bitwise_or(weak, strong)
    # katak chiziqlarini kuchsiz niqobdan oldindan olib tashlaymiz (ular siyohni bir-biriga ulab yubormasin)
    h, w = weak.shape
    gl = cv2.morphologyEx(weak, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (w // 30, 1)))
    gl |= cv2.morphologyEx(weak, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, h // 30)))
    weak = weak & ~(gl & ~strong) if False else np.where((gl > 0) & (strong == 0), 0, weak).astype(np.uint8)
    # gisterezis: kuchsiz siyoh faqat kuchli siyohga ulangan bo'lsa olinadi
    n, lab = cv2.connectedComponents(weak, connectivity=8)
    keep = np.zeros(n, bool)
    keep[np.unique(lab[strong > 0])] = True
    keep[0] = False
    m = keep[lab].astype(np.uint8) * 255
    m = cv2.medianBlur(m, 3)
    # katak chiziqlari: uzun va ingichka
    h, w = m.shape
    long_h = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (w // 18, 1)))
    long_v = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, h // 18)))
    m = cv2.subtract(m, cv2.bitwise_or(long_h, long_v))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    return m


def glyphs(bgr: np.ndarray, min_h_frac: float = 0.012, merge_gap: float = 0.35) -> list[Glyph]:
    m = ink_mask(bgr)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    H = bgr.shape[0]
    boxes = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 12 or max(w, h) < H * min_h_frac:
            continue
        if w > H * 0.15 or h > H * 0.15:
            continue
        boxes.append([x, y, x + w, y + h])
    # bir belgining bo'laklarini birlashtirish (ramkalar ustma-ust yoki juda yaqin)
    changed = True
    while changed:
        changed = False
        out = []
        while boxes:
            a = boxes.pop()
            for b in boxes:
                ah, bh = a[3] - a[1], b[3] - b[1]
                gap = merge_gap * min(ah, bh)
                ox = min(a[2], b[2]) - max(a[0], b[0])
                oy = min(a[3], b[3]) - max(a[1], b[1])
                if ox > -gap * 0.3 and oy > -gap and ox > -2:
                    # gorizontal ustma-ust tushsa (bir ustunda) yoki deyarli tegib tursa
                    if ox > 0.3 * min(a[2] - a[0], b[2] - b[0]) or (ox > -2 and oy > 0):
                        b[:] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                        changed = True
                        break
            else:
                out.append(a)
        boxes = out
    res = []
    for x0, y0, x1, y1 in boxes:
        res.append(Glyph(x0, y0, x1 - x0, y1 - y0, m[y0:y1, x0:x1].copy()))
    return res


def rows(gs: list[Glyph]) -> list[list[Glyph]]:
    """Belgilarni qatorlarga ajratish (markaz y bo'yicha, o'rtacha balandlik oralig'i)."""
    if not gs:
        return []
    med_h = float(np.median([g.h for g in gs]))
    out: list[list[Glyph]] = []
    for g in sorted(gs, key=lambda g: g.cy):
        if out and abs(g.cy - np.median([q.cy for q in out[-1]])) < med_h * 0.75:
            out[-1].append(g)
        else:
            out.append([g])
    return [sorted(r, key=lambda g: g.x) for r in out]


def contact_sheet(bgr: np.ndarray, gs: list[Glyph], labels: list[str] | None = None) -> np.ndarray:
    vis = bgr.copy()
    for i, g in enumerate(gs):
        cv2.rectangle(vis, (g.x, g.y), (g.x + g.w, g.y + g.h), (0, 160, 0), 1)
        t = labels[i] if labels else str(i)
        cv2.putText(vis, t, (g.x, g.y - 2), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 255), 1)
    return vis
