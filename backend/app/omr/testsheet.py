"""Sintetik test varag'i ("1 a", "2 c", ...) va unga telefon surati effektlari.

Jonli tekshiruvni (live_test.py) haqiqiy suratlarsiz ham sinash uchun:
  * harflar cv2'ning qo'lyozmaga o'xshash shrifti bilan, har safar boshqacha qiyshayib chiziladi;
  * raqamlar proto.py dagi qo'lyozma raqamlardan (model ko'rmagan sklearn yarmi);
  * har bir harf va qatorning haqiqiy ramkasi qaytadi, effektlardan keyin ham asl surat koordinatasida.
"""

from __future__ import annotations

import cv2
import numpy as np

from . import proto

INK = proto.INK
LETTERS = "abcd"


def _wobble(rng: np.random.Generator, pts: np.ndarray, amp: float) -> np.ndarray:
    """Qo'l titrashi: nuqtalarga silliq shovqin."""
    n = len(pts)
    noise = rng.normal(0, amp, (max(4, n // 6), 2))
    idx = np.linspace(0, len(noise) - 1, n)
    smooth = np.stack([np.interp(idx, np.arange(len(noise)), noise[:, k]) for k in range(2)], 1)
    return pts + smooth


def letter_glyph(rng: np.random.Generator, ch: str, height: int) -> np.ndarray:
    """Bitta kichik harfning qo'lyozma tasviri (siyoh=255). `height` - x-balandlik (a, c);
    b va d ning tik chizig'i undan ~1.7 marta baland."""
    S = 4  # katta chizib, keyin kichraytiramiz: chiziqlar silliq chiqadi
    xh = height * S
    rx, ry = xh * rng.uniform(0.38, 0.5), xh * 0.5
    asc = xh * rng.uniform(0.6, 0.8)
    W, H = int(xh * 2.2), int(xh + asc + xh * 0.6)
    img = np.zeros((H, W), np.uint8)
    cx, cy = W / 2, H - xh * 0.3 - ry
    th = int(S * rng.uniform(2.0, 3.4))
    amp = xh * 0.02

    def arc(a0, a1, n=60):
        t = np.deg2rad(np.linspace(a0, a1, n))
        return np.stack([cx + rx * np.cos(t), cy + ry * np.sin(t)], 1)

    strokes = []
    if ch == "c":
        gap = rng.uniform(55, 80)  # o'ng tomonda ochiq
        strokes.append(arc(-gap / 2 - 5, -360 + gap / 2))
    else:
        start = rng.uniform(-40, -10) if ch == "a" else rng.uniform(-30, 30)
        strokes.append(arc(start, start - 360 - rng.uniform(0, 20)))  # yopiq halqa (ozgina ustma-ust)
        top = cy - ry - (asc if ch in "bd" else 0) + rng.uniform(-0.05, 0.05) * xh
        side = -1 if ch == "b" else 1
        sx = cx + side * rx * rng.uniform(0.92, 1.05)
        bottom = cy + ry * rng.uniform(0.9, 1.0) + (xh * rng.uniform(0.0, 0.12) if ch != "b" else 0)
        stem = np.stack([np.linspace(sx + rng.uniform(-0.06, 0.06) * xh, sx, 40), np.linspace(top, bottom, 40)], 1)
        strokes.append(stem)
        if ch in "ad" and rng.random() < 0.5:  # pastdagi kichik dumcha
            strokes.append(np.array([[sx, bottom], [sx + xh * 0.12, bottom - xh * 0.06]]))
    for st in strokes:
        pts = _wobble(rng, st, amp) if len(st) > 2 else st
        cv2.polylines(img, [np.round(pts).astype(np.int32)], False, 255, th, cv2.LINE_AA)
    # qiyshayish (o'ngga yotiq yozuv) va ozgina burilish
    shear = rng.uniform(-0.25, 0.05)
    A = np.float32([[1, shear, -shear * H / 2], [0, 1, 0]])
    img = cv2.warpAffine(img, A, (W, H))
    img = cv2.resize(img, None, fx=1 / S, fy=1 / S, interpolation=cv2.INTER_AREA)
    _, img = cv2.threshold(img, 110, 255, cv2.THRESH_BINARY)
    ys, xs = np.nonzero(img)
    return img[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


def make_sheet(seed: int, n: int = 10, key: str | None = None):
    """Katakli varaqqa n ta qator. Qaytadi: (rasm, kalit, qatorlar[{q, letter, letter_box, row_box}])."""
    rng = np.random.default_rng(seed)
    cell = 40
    H, W = max(900, 140 + n * 2 * cell + 120), 900
    page = np.full((H, W, 3), (246, 250, 252), np.uint8)
    for x in range(0, W, cell):
        cv2.line(page, (x, 0), (x, H), proto.GRID, 1)
    for y in range(0, H, cell):
        cv2.line(page, (0, y), (W, y), proto.GRID, 1)
    key = key or "".join(rng.choice(list(LETTERS), n))
    rows = []
    x0 = 200 + int(rng.integers(-20, 20))
    for i in range(n):
        q = i + 1
        y = 120 + i * 2 * cell + int(rng.integers(-5, 6))
        xe = proto.write_number(page, rng, str(q), x0, y, 30)
        g = letter_glyph(rng, key[i], int(rng.integers(17, 23)))
        lx = xe + int(rng.integers(2, 16))  # "1 a": bitta bo'shliq, harf eniga yaqin
        ly = y + 30 - g.shape[0]  # harflar raqam bilan bir tayanch chiziqda
        proto.stamp(page, g, lx, ly, INK)
        lb = (lx, ly, lx + g.shape[1], ly + g.shape[0])
        rows.append({"q": q, "letter": key[i], "letter_box": lb, "row_box": (x0, min(y, ly), lb[2], max(y + 30, lb[3]))})
    return page, key, rows


def warp_boxes(rows: list[dict], M: np.ndarray) -> list[dict]:
    """Ramkalarni (varaq koordinatasi) M perspektivasi bilan suratga o'tkazadi."""
    out = []
    for r in rows:
        r2 = dict(r)
        for k in ("letter_box", "row_box"):
            x0, y0, x1, y1 = r[k]
            pts = cv2.perspectiveTransform(np.float32([[[x0, y0]], [[x1, y0]], [[x1, y1]], [[x0, y1]]]), M).reshape(-1, 2)
            r2[k] = (*pts.min(0), *pts.max(0))
        out.append(r2)
    return out


def photo(page: np.ndarray, rows: list[dict], seed: int, rotate: float = 0.0, scale: float = 1.0):
    """Telefon surati: perspektiva + soya + shovqin (proto), keyin burish va kichraytirish."""
    img, M = proto.photo_effects(page, seed)
    if rotate:
        h, w = img.shape[:2]
        R = cv2.getRotationMatrix2D((w / 2, h / 2), rotate, 1.0)
        img = cv2.warpAffine(img, R, (w, h), borderValue=(90, 90, 90))
        M = np.vstack([R, [0, 0, 1]]) @ M
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        M = np.diag([scale, scale, 1.0]) @ M
    return img, warp_boxes(rows, M)
