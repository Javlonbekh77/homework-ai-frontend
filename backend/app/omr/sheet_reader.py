"""Test varag'ini bitta rasmdan o'qish: sahifaning ISTALGAN joyidagi "1 d", "5d", "10 d" juftlari.

Joylashuvga bog'liq emas (bir ustun, uch ustun, aralash): har bir yozuv o'zining eng yaqin
qo'shnisi bilan juftlanadi.

  1. Siyoh (omr_v2.prepare: yorug'lik, katak va qizil chiziqni olib tashlash).
  2. Siyoh bo'laklarini "so'z"larga yig'ish: bir qatorda, orasidagi bo'shliq kichik bo'lgan bo'laklar.
  3. So'zda eng o'ngdagi bo'lak - harf, chapdagilari - savol raqami.
  4. Raqam: MNIST CNN (digits.onnx); bir-biriga tegib ketgan "10" kabi bo'laklar bo'lib o'qiladi.
     Harf: EMNIST'da o'qitilgan CNN (letters.onnx, bo'lmasa test_reader_v1 shakl qoidalari).
  5. Ramkalar asl rasm koordinatalariga (0..1) qaytariladi.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import omr_v2 as v2
from . import test_reader_v1 as tr
from .digits import CLASSES, default_model, normalize
from .live_test import _Back
from .letters import classify_letter

CELL = 60  # ishchi rasmda bitta katak, px
MAX_SIDE = 2400
LINK_GAP = 1.1  # bir so'zdagi bo'laklar orasidagi eng katta bo'shliq (balandlikka nisbatan)


@dataclass
class Pair:
    number: int | None
    number_conf: float
    letter: str
    letter_conf: float
    letter_scores: dict[str, float]
    box: list[float]  # butun juft, 0..1
    number_box: list[float] | None
    letter_box: list[float]
    by: str = "cnn"

    def to_json(self) -> dict:
        return {k: getattr(self, k) for k in ("number", "number_conf", "letter", "letter_conf", "letter_scores",
                                              "box", "number_box", "letter_box", "by")}


@dataclass
class SheetResult:
    width: int
    height: int
    pairs: list[Pair] = field(default_factory=list)
    lone: list[list[float]] = field(default_factory=list)  # jufti topilmagan yozuvlar
    ms: int = 0

    def to_json(self) -> dict:
        return {"width": self.width, "height": self.height, "ms": self.ms,
                "pairs": [p.to_json() for p in self.pairs], "lone": self.lone}


def components(ink: np.ndarray, cell: float) -> list[dict]:
    """test_reader_v1.components kabi, lekin ingichka tik chiziqni tashlamaydi: "1" aynan shunday yoziladi.
    Katak qoldig'i bo'lsa, u hech qaysi harfga yopishmaydi va juftga kirmaydi."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink)
    out = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if h < cell * 0.25 or a < cell * 0.6:
            continue  # nuqta va dog'lar
        if h > cell * 1.6 or w > cell * 3:
            continue  # katak chizig'i bo'lagi yoki katta chizma
        if h < w * 0.22 and w > cell * 0.5:
            continue  # yotiq chiziq qoldig'i
        out.append({"id": i, "x": int(x), "y": int(y), "w": int(w), "h": int(h), "cx": x + w / 2, "cy": y + h / 2,
                    "mask": (lab[y : y + h, x : x + w] == i).astype(np.uint8) * 255})
    return out


def words(comps: list[dict]) -> list[list[dict]]:
    """Bo'laklarni so'zlarga yig'ish: bir qatorda (vertikal ustma-ust) va yaqin turganlar bitta so'z."""
    comps = sorted(comps, key=lambda c: c["x"])
    parent = list(range(len(comps)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, a in enumerate(comps):
        best, best_gap = None, None
        for j in range(i + 1, len(comps)):
            b = comps[j]
            h = max(a["h"], b["h"])
            gap = b["x"] - (a["x"] + a["w"])
            if gap > LINK_GAP * h:
                break  # x bo'yicha saralangan: keyingilari yanada uzoqda
            overlap = min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"])
            if overlap < 0.35 * min(a["h"], b["h"]):
                continue  # boshqa qatorda
            if best is None or gap < best_gap:
                best, best_gap = j, gap
        if best is not None:  # faqat eng yaqin o'ng qo'shni bilan: ustunlar bir-biriga qo'shilmaydi
            parent[find(best)] = find(i)
    groups: dict[int, list[dict]] = {}
    for i, c in enumerate(comps):
        groups.setdefault(find(i), []).append(c)
    return [sorted(g, key=lambda c: c["x"]) for g in groups.values()]


def _read_digit_masks(masks: list[np.ndarray]) -> tuple[str, float] | None:
    batch = [normalize(m) for m in masks]
    if any(b is None for b in batch):
        return None
    probs = default_model().predict_proba(np.stack(batch))
    digits = "".join(CLASSES[int(i)] for i in probs.argmax(1))
    if "-" in digits:
        return None
    return digits, float(np.prod(probs.max(1)))


def _split(mask: np.ndarray) -> list[np.ndarray] | None:
    """Tegib ketgan ikki raqamni (masalan "10") eng ingichka ustun bo'yicha ikkiga bo'lish."""
    h, w = mask.shape
    if w < 0.75 * h:
        return None
    col = (mask > 0).sum(0).astype(float)
    lo, hi = int(w * 0.3), int(w * 0.7)
    if hi <= lo:
        return None
    cut = lo + int(np.argmin(col[lo:hi]))
    left, right = mask[:, :cut], mask[:, cut:]
    if left.sum() == 0 or right.sum() == 0:
        return None
    return [left, right]


def read_number(parts: list[dict]) -> tuple[int | None, float]:
    """Harfdan oldingi bo'laklar -> savol raqami. Bitta bo'lak ikki raqam bo'lishi mumkin."""
    if not parts:
        return None, 0.0
    best: tuple[str, float] | None = None
    options = [[c["mask"] for c in parts]]
    # har bir keng bo'lakni bo'lib ko'ramiz
    for k, c in enumerate(parts):
        sp = _split(c["mask"])
        if sp:
            options.append([m for j, p in enumerate(parts) for m in (sp if j == k else [p["mask"]])])
    for opt in options:
        if len(opt) > 2:
            continue  # savollar 1..99
        r = _read_digit_masks(opt)
        if r and (best is None or r[1] > best[1]):
            best = r
    if best is None or best[0].startswith("0"):
        return None, 0.0
    return int(best[0]), round(best[1], 3)


def read_sheet(image: np.ndarray) -> SheetResult:
    t0 = time.perf_counter()
    H, W = image.shape[:2]
    page, M = v2.find_page(image)
    options = ([(page, M)] if M is not None else []) + [(image, None)]

    best = None
    for img, m in options:
        work, masks, cell, R, s = tr.prepared(img, cell=CELL, max_side=MAX_SIDE)
        comps = components(masks[1], cell)
        ws = words(comps)
        n_pairs = sum(len(w) >= 2 for w in ws)
        if best is None or n_pairs > best[0]:
            best = (n_pairs, ws, masks, _Back(s, R, m), cell)
    _, ws, masks, back, cell = best

    res = SheetResult(width=W, height=H)
    pairs_raw = [w for w in ws if len(w) >= 2]
    letters = [w[-1] for w in pairs_raw]
    x_height = float(np.median([c["h"] for c in letters])) if letters else cell * 0.6
    for w in ws:
        if len(w) < 2 and w[0]["h"] < 0.5 * x_height:
            continue  # yolg'iz mayda bo'lak: dog'
        box = lambda cs: back.box((min(c["x"] for c in cs), min(c["y"] for c in cs),
                                   max(c["x"] + c["w"] for c in cs), max(c["y"] + c["h"] for c in cs)), W, H)
        if len(w) < 2:
            res.lone.append(box(w))
            continue
        letter = w[-1]
        num, num_conf = read_number(w[:-1])
        ch, conf, scores, by = classify_letter(letter, masks, x_height)
        res.pairs.append(Pair(number=num, number_conf=num_conf, letter=ch, letter_conf=conf, letter_scores=scores,
                              box=box(w), number_box=box(w[:-1]), letter_box=box([letter]), by=by))
    # tartib: savol raqami bo'yicha (o'qilmaganlar oxirida, joylashuv bo'yicha)
    res.pairs.sort(key=lambda p: (p.number is None, p.number or 0, p.box[0], p.box[1]))
    res.ms = round((time.perf_counter() - t0) * 1000)
    return res
