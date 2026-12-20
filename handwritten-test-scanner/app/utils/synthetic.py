"""Sintetik test sahifalari: EMNIST **test** qismidagi haqiqiy qo'lyozma belgilaridan yig'iladi.

Bu belgilar modelni o'qitishda ishlatilmagan. Sahifa daftar katagi/chizig'i, ruchka rangi, notekis
yorug'lik, burilish va perspektiva bilan "suratga olinadi". Natijalar hisobotlarda doim "sintetik" deb
ko'rsatiladi: ular haqiqiy daftar suratlari o'rnini bosmaydi.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache

import cv2
import numpy as np

from app.services.dataset_service import EMNIST_DIR, EMNIST_MAP, _idx

INKS = {"blue": (150, 60, 25), "black": (35, 35, 35), "purple": (140, 40, 110)}
# harflarning raqamga nisbatan balandligi (EMNIST o'lchamni saqlamaydi, shuning uchun qo'lda)
REL_HEIGHT = {"a": 0.62, "c": 0.6, "b": 1.0, "d": 1.0, "A": 1.0, "B": 1.0, "C": 1.0, "D": 1.0}


@dataclass
class Truth:
    question: int
    answer: str  # katta harf
    box: tuple[int, int, int, int] = (0, 0, 0, 0)  # [x0,y0,x1,y1] sahifada (surat o'zgarishidan oldin)
    number_center: tuple[float, float] = (0.0, 0.0)  # yakuniy rasmda
    letter_center: tuple[float, float] = (0.0, 0.0)  # yakuniy rasmda
    number_box: tuple[int, int, int, int] = (0, 0, 0, 0)
    letter_box: tuple[int, int, int, int] = (0, 0, 0, 0)


@dataclass
class Page:
    image: np.ndarray
    truth: list[Truth]
    meta: dict = field(default_factory=dict)


@lru_cache(maxsize=1)
def _pool() -> dict[str, list[np.ndarray]]:
    imgs = _idx(EMNIST_DIR / "emnist-byclass-test-images-idx3-ubyte.gz")
    labels = _idx(EMNIST_DIR / "emnist-byclass-test-labels-idx1-ubyte.gz")
    pool: dict[str, list[np.ndarray]] = {}
    for code, ch in EMNIST_MAP.items():
        idx = np.nonzero(labels == code)[0][:600]
        pool[ch] = [imgs[i].T.copy() for i in idx]
    return pool


def _glyph(ch: str, height: int, rng: np.random.Generator) -> np.ndarray:
    g = _pool()[ch][int(rng.integers(len(_pool()[ch])))]
    ys, xs = np.nonzero(g > 40)
    g = g[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    h = max(6, int(height * (REL_HEIGHT.get(ch, 1.0)) * rng.uniform(0.9, 1.1)))
    w = max(3, int(g.shape[1] * h / g.shape[0]))
    g = cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
    k = int(rng.integers(0, 3))
    if k:
        g = cv2.dilate(g, np.ones((k + 1, k + 1), np.uint8))
    return g


def _paper(h: int, w: int, kind: str, cell: int, rng: np.random.Generator) -> np.ndarray:
    base = np.full((h, w, 3), rng.integers(228, 250), np.uint8)
    line = tuple(int(v) for v in rng.choice([[205, 180, 150], [200, 190, 170], [190, 170, 160]]))
    off = int(rng.integers(0, cell))
    if kind in ("grid", "lined"):
        for y in range(off, h, cell):
            cv2.line(base, (0, y), (w, y), line, 1)
    if kind == "grid":
        for x in range(off, w, cell):
            cv2.line(base, (x, 0), (x, h), line, 1)
    return base


def _draw(page: np.ndarray, glyph: np.ndarray, x: int, y_base: int, ink: tuple[int, int, int], descend: bool = False) -> tuple[int, int, int, int]:
    h, w = glyph.shape
    y0 = y_base - h + (int(0.25 * h) if descend else 0)
    x0 = x
    H, W = page.shape[:2]
    if x0 < 0 or y0 < 0 or x0 + w > W or y0 + h > H:
        return (x0, y0, x0 + w, y0 + h)
    a = (glyph.astype(np.float32) / 255)[..., None] * 0.95
    roi = page[y0 : y0 + h, x0 : x0 + w].astype(np.float32)
    page[y0 : y0 + h, x0 : x0 + w] = (roi * (1 - a) + np.array(ink, np.float32) * a).astype(np.uint8)
    return (x0, y0, x0 + w, y0 + h)


def write_pair(page: np.ndarray, q: int, letter: str, x: int, y_base: int, dh: int, ink, rng: np.random.Generator,
               sep: str | None = None, gap: float | None = None) -> tuple[Truth, int]:
    """Bitta "12b" juftini chizadi. Qaytadi: (haqiqat, egallagan eni)."""
    cx = x
    boxes = []
    for d in str(q):
        g = _glyph(d, dh, rng)
        boxes.append(_draw(page, g, cx, y_base + int(rng.integers(-2, 3)), ink))
        cx = boxes[-1][2] + int(dh * rng.uniform(0.05, 0.25))
    if sep:
        t = max(2, dh // 14)
        if sep == ".":
            cv2.circle(page, (cx + t, y_base - t), t, ink, -1)
            cx += 3 * t + int(dh * 0.1)
        elif sep == "-":
            cv2.line(page, (cx, y_base - dh // 2), (cx + dh // 3, y_base - dh // 2), ink, t)
            cx += dh // 3 + int(dh * 0.15)
        elif sep == ")":
            cv2.ellipse(page, (cx, y_base - dh // 2), (dh // 5, dh // 2), 0, -70, 70, ink, t)
            cx += dh // 5 + int(dh * 0.15)
    cx += int(dh * (gap if gap is not None else rng.uniform(0.15, 0.7)))
    lg = _glyph(letter, dh, rng)
    lb = _draw(page, lg, cx, y_base + int(rng.integers(-3, 4)), ink)
    boxes.append(lb)
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    nb = boxes[:-1]
    number_box = (min(b[0] for b in nb), min(b[1] for b in nb), max(b[2] for b in nb), max(b[3] for b in nb))
    return Truth(q, letter.upper(), (x0, y0, x1, y1), number_box=number_box, letter_box=lb), x1 - x


def layout_positions(kind: str, n: int, rng: np.random.Generator, page_w: int, page_h: int, dh: int) -> list[tuple[int, int, int]]:
    """(savol, x, y_tayanch) ro'yxati. kind: A (bitta ustun), B (teng ustunlar), C (notekis ustunlar),
    D (qatorlab, har qatorda har xil son), E (katta: 4-5 ustun), R (aralash tartib)."""
    step_y = int(dh * rng.uniform(1.6, 2.1))
    top, left = int(dh * 2), int(dh * 1.5)
    digits = len(str(n))
    # ustun eni: son (har raqam ~0.8 dh) + bo'shliq + harf + ustunlar orasidagi kamida ~1.3 dh joy
    col_w = int(dh * (0.85 * digits + 0.7 + 0.9 + rng.uniform(1.3, 2.2)))
    qs = list(range(1, n + 1))
    out = []
    if kind == "A":
        for i, q in enumerate(qs):
            out.append((q, left + int(rng.integers(-dh // 4, dh // 4)), top + i * step_y))
    elif kind in ("B", "C", "E"):
        if kind == "B":
            per = int(np.ceil(n / int(rng.integers(2, 4))))
            sizes = [per] * (n // per) + ([n % per] if n % per else [])
        elif kind == "E":
            per = int(np.ceil(n / 5)) if n > 60 else int(np.ceil(n / 4))
            sizes = [per] * (n // per) + ([n % per] if n % per else [])
        else:
            sizes, left_n = [], n
            while left_n > 0:
                s = int(min(left_n, rng.integers(2, max(3, n // 2 + 1))))
                sizes.append(s)
                left_n -= s
        k = 0
        for c, s in enumerate(sizes):
            for r in range(s):
                out.append((qs[k], left + c * col_w + int(rng.integers(-dh // 5, dh // 5)), top + r * step_y + int(rng.integers(-dh // 8, dh // 8))))
                k += 1
    elif kind in ("D", "R"):
        k, row = 0, 0
        order = qs.copy()
        if kind == "R":
            rng.shuffle(order)
        while k < n:
            per_row = int(rng.integers(1, 5))
            x = left
            for _ in range(per_row):
                if k >= n:
                    break
                out.append((order[k], x, top + row * step_y))
                x += int(dh * (0.85 * len(str(order[k])) + 1.6 + rng.uniform(1.2, 2.0)))
                k += 1
            row += 1
    return out


def make_page(n: int, layout: str = "A", seed: int = 0, ink: str = "blue", paper: str = "grid", upper: float = 0.2,
              rotate: float = 0.0, perspective: float = 0.0, missing: list[int] | None = None,
              duplicate: list[int] | None = None, separators: bool = False, dh: int | None = None) -> Page:
    rng = np.random.default_rng(seed)
    dh = dh or int(rng.integers(44, 64))
    pos = layout_positions(layout, n, rng, 0, 0, dh)
    max_x = max(x for _, x, _ in pos) + dh * 5
    max_y = max(y for _, _, y in pos) + dh * 2
    W, H = max(1200, max_x), max(1500, max_y)
    cell = int(rng.integers(34, 52))
    page = _paper(H, W, paper, cell, rng)
    inkc = INKS[ink]
    truth = []
    missing = set(missing or [])
    for q, x, y in pos:
        if q in missing:
            continue
        letter = str(rng.choice(list("ABCD")))
        letter = letter if rng.random() < upper else letter.lower()
        sep = str(rng.choice([".", "-", ")"])) if separators and rng.random() < 0.5 else None
        t, _ = write_pair(page, q, letter, x, y, dh, inkc, rng, sep=sep)
        truth.append(t)
    for q in duplicate or []:
        x = max_x - dh * 3
        y = int(rng.integers(dh * 2, H - dh * 2))
        letter = str(rng.choice(list("abcd")))
        t, _ = write_pair(page, q, letter, x, y, dh, inkc, rng)
        truth.append(t)
    img, T = photo(page, rng, rotate, perspective)

    def center(b):
        p = cv2.perspectiveTransform(np.float32([[[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]]]), T)[0, 0]
        return float(p[0]), float(p[1])

    for t in truth:
        t.number_center, t.letter_center = center(t.number_box), center(t.letter_box)
    return Page(img, truth, {"layout": layout, "n": n, "ink": ink, "paper": paper, "dh": dh, "seed": seed,
                             "missing": sorted(missing), "duplicate": list(duplicate or [])})


def photo(page: np.ndarray, rng: np.random.Generator, rotate: float, perspective: float) -> tuple[np.ndarray, np.ndarray]:
    """Qaytadi: (surat, sahifa -> surat gomografiyasi)."""
    H, W = page.shape[:2]
    pad = int(0.08 * max(H, W))
    canvas = np.full((H + 2 * pad, W + 2 * pad, 3), (70, 70, 75), np.uint8)
    canvas[pad : pad + H, pad : pad + W] = page
    ch, cw = canvas.shape[:2]
    src = np.float32([[pad, pad], [pad + W, pad], [pad + W, pad + H], [pad, pad + H]])
    j = perspective * min(H, W)
    dst = src + rng.uniform(-j, j, (4, 2)).astype(np.float32)
    M = cv2.getPerspectiveTransform(src, dst)
    R = np.vstack([cv2.getRotationMatrix2D((cw / 2, ch / 2), rotate, 1.0), [0, 0, 1]])
    img = cv2.warpPerspective(canvas, R @ M, (cw, ch), flags=cv2.INTER_LINEAR, borderValue=(70, 70, 75))
    # notekis yorug'lik + shovqin + biroz xiralik + JPEG
    yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
    g = 0.85 + 0.2 * (xx / cw) * rng.uniform(0.5, 1) + 0.1 * (yy / ch)
    img = np.clip(img.astype(np.float32) * g[..., None] + rng.normal(0, 3, img.shape), 0, 255).astype(np.uint8)
    img = cv2.GaussianBlur(img, (3, 3), rng.uniform(0.3, 0.9))
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    P = np.array([[1, 0, pad], [0, 1, pad], [0, 0, 1]], np.float64)
    return cv2.imdecode(buf, cv2.IMREAD_COLOR), (R @ M @ P)
