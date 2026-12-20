"""Jonli test tekshiruvi: bitta kamera kadridan "1 a", "2 c", ... qatorlarini o'qish.

test_reader_v1 (harfni shakl belgilari bilan aniqlash) ustiga quriladi va qo'shadi:
  * sahifani topib to'g'rilash (omr_v2.find_page) va ramkalarni ASL KADRGA qaytarish:
    ishchi rasm -> masshtab (1/s) -> burilish (R^-1) -> sahifa perspektivasi (M^-1);
  * savol raqamini CNN (digits.onnx) bilan o'qish;
  * sifat belgilari: xiralik, qorong'ilik, varaq juda uzoqda;
  * tezlik: ishchi rasm `MAX_SIDE` dan oshmaydi (bir kadr ~0.1-0.2 s).

Natija JSON'ga tayyor dict (read_frame). Ramkalar kadr o'lchamiga nisbatan 0..1 da: [x0, y0, x1, y1].
Kadr hech qayerga yozilmaydi.
"""

from __future__ import annotations

import time

import cv2
import numpy as np

from . import omr_v2 as v2
from . import test_reader_v1 as tr
from .digits import CLASSES, default_model, normalize

MAX_SIDE = 1800  # ishchi rasmning eng uzun tomoni (px): 1280 px kadrda ~0.15 s
GAP = 2.0  # raqam va harf orasidagi bo'shliq, harf balandligiga nisbatan (v1: 1.2). Kengroq yozuvni ham oladi
BLUR_VAR = 18.0  # Laplacian dispersiyasi shundan past -> "xira"
DARK_MEDIAN = 70  # kadr yorqinligi medianasi shundan past -> "qorong'i"
TOO_FAR = 0.014  # harf balandligi kadrning uzun tomonining shu qismidan kichik -> "uzoq"


def quality(gray: np.ndarray) -> dict:
    """Kadr sifati. Kichraytirilgan nusxada o'lchanadi, shuning uchun kadr o'lchamiga bog'liq emas."""
    s = 640 / max(gray.shape)
    small = cv2.resize(gray, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else gray
    h, w = small.shape
    center = small[h // 4 : 3 * h // 4, w // 4 : 3 * w // 4]
    blur = float(cv2.Laplacian(center, cv2.CV_64F).var())
    bright = float(np.median(small))
    return {"blur": blur < BLUR_VAR, "dark": bright < DARK_MEDIAN, "_blur_var": round(blur, 1), "_median": round(bright)}


def paper_fraction(frame: np.ndarray) -> float:
    """Kadrdagi eng katta yorug' (qog'ozga o'xshash) sohaning ulushi. Qatorlar topilmaganda
    "varaq juda uzoqda" ni aniqlash uchun: qog'oz bor, lekin kichkina."""
    s = 320 / max(frame.shape[:2])
    small = cv2.resize(frame, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    v = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2HSV)[..., 2], (5, 5), 0)
    if v.std() < 8:  # bir xil yuza (devor, stol): qog'oz yo'q
        return 0.0
    _, bright = cv2.threshold(v, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    cnts, _ = cv2.findContours(bright, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return 0.0
    return float(cv2.contourArea(max(cnts, key=cv2.contourArea)) / (small.shape[0] * small.shape[1]))


class _Back:
    """Ishchi rasm koordinatalari -> asl kadr koordinatalari."""

    def __init__(self, s: float, R: np.ndarray | None, M: np.ndarray | None):
        self.s = s
        self.Rinv = cv2.invertAffineTransform(R) if R is not None else None
        self.Minv = np.linalg.inv(M) if M is not None else None

    def points(self, pts: np.ndarray) -> np.ndarray:
        p = np.asarray(pts, np.float64).reshape(-1, 2) / self.s
        if self.Rinv is not None:
            p = p @ self.Rinv[:, :2].T + self.Rinv[:, 2]
        if self.Minv is not None:
            p = cv2.perspectiveTransform(p.reshape(-1, 1, 2), self.Minv).reshape(-1, 2)
        return p

    def box(self, b, W: int, H: int) -> list[float]:
        """[x0,y0,x1,y1] ishchi rasmda -> asl kadrda 0..1 (to'rt burchakni o'girib, o'rab olgan to'rtburchak)."""
        x0, y0, x1, y1 = b
        p = self.points(np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], np.float64))
        lo, hi = p.min(0), p.max(0)
        return [round(float(np.clip(lo[0] / W, 0, 1)), 4), round(float(np.clip(lo[1] / H, 0, 1)), 4),
                round(float(np.clip(hi[0] / W, 0, 1)), 4), round(float(np.clip(hi[1] / H, 0, 1)), 4)]


def read_number(row: list[dict]) -> tuple[int | None, float]:
    """Qatorning harfdan oldingi bo'laklari = savol raqami. Har bo'lak bitta raqam (CNN)."""
    parts = [c for c in row[:-1]]
    if not parts:
        return None, 0.0
    batch = []
    for c in parts:
        m = normalize(c["mask"])
        if m is None:
            return None, 0.0
        batch.append(m)
    probs = default_model().predict_proba(np.stack(batch))
    digits = [CLASSES[int(i)] for i in probs.argmax(1)]
    if "-" in digits:
        return None, 0.0
    conf = float(np.prod(probs.max(1)))
    try:
        return int("".join(digits)), round(conf, 3)
    except ValueError:
        return None, 0.0


def _analyze(img: np.ndarray, M: np.ndarray | None):
    work, masks, cell, R, s = tr.prepared(img, max_side=MAX_SIDE)
    answers = tr.answers_from(masks, cell, GAP, keep_rows=True)
    return answers, _Back(s, R, M), cell


def read_frame(frame: np.ndarray, expected_count: int | None = None) -> dict:
    """Bitta kadr -> {page_found, quality, rows[], ms}. frame: BGR, asl kadr."""
    t0 = time.perf_counter()
    H, W = frame.shape[:2]
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    q = quality(gray)

    page, M = v2.find_page(frame)
    # avval to'g'rilangan sahifa (topilgan bo'lsa), keyin kadrning o'zi
    options = ([(page, M)] if M is not None else []) + [(frame, None)]

    def good(ans):  # kalitdagi savollar soniga qanchalik yaqin
        return -abs(len(ans) - expected_count) if expected_count else len(ans)

    best = None
    for img, m in options:
        ans, back, cell = _analyze(img, m)
        if best is None or good(ans) > good(best[0]):
            best = (ans, back, cell, m is not None)
        if expected_count is None or len(ans) == expected_count:
            break  # yetarli: ikkinchi variantga vaqt sarflamaymiz
    answers, back, _, page_found = best

    rows = []
    heights = []
    for a in answers:
        num, num_conf = read_number(a["row"])
        lb = back.box(a["letter_box"], W, H)
        x0 = min(a["number_box"][0], a["letter_box"][0])
        y0 = min(a["number_box"][1], a["letter_box"][1])
        x1 = max(a["number_box"][2], a["letter_box"][2])
        y1 = max(a["number_box"][3], a["letter_box"][3])
        heights.append((lb[3] - lb[1]) * H)
        rows.append({"index": a["q"], "number_read": num, "number_conf": num_conf,
                     "letter": a["letter"], "letter_conf": float(a["conf"]),
                     "letter_box": lb, "row_box": back.box((x0, y0, x1, y1), W, H)})

    if heights:
        too_far = float(np.median(heights)) < TOO_FAR * max(H, W)
    else:  # qatorlar yo'q: qog'oz ko'rinyapti, lekin kadrning kichik qismi bo'lsa - uzoqda
        too_far = 0.01 < paper_fraction(frame) < 0.2
    quality_out = {"blur": q["blur"], "dark": q["dark"], "too_far": bool(too_far)}
    return {"page_found": bool(page_found or rows), "quality": quality_out, "rows": rows,
            "ms": round((time.perf_counter() - t0) * 1000)}
