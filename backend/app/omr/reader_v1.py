"""1-versiya (doira va to'rtburchak konturlari). Faqat solishtirish uchun saqlangan, lab endi reader.py (omr_v2) ni ishlatadi.

proto.py dagi algoritmning toza versiyasi:
  1) yorug'likni tekislab siyoh niqobini olish, katak chiziqlarini olib tashlash;
  2) konturlardan doira (misol raqami) va to'rtburchak (javob) ni ajratish;
  3) ichidagi belgilarni chapdan o'ngga ajratib, CNN (digits.onnx) bilan o'qish;
  4) har bir doirani shu qatordagi, o'ng tomondagi eng yaqin to'rtburchakka bog'lash.

Barcha piksel chegaralari ~1000 px kenglikdagi sahifa uchun tanlangan, shuning uchun
rasm avval shu o'lchamga keltiriladi. Koordinatalar 0..1 oralig'ida (rasm o'lchamiga nisbatan) qaytariladi.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

# "dekompressiya bombasi" himoyasi: 40 Mpx dan katta rasmlarni OpenCV o'qimaydi (cv2 importidan oldin)
os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", str(40_000_000))

import cv2  # noqa: E402
import numpy as np

from .digits import CLASSES, DigitModel, default_model, normalize

WORK_WIDTH = 1000  # algoritm shu kenglikda ishlaydi
MAX_SIDE = 1600  # juda cho'ziq rasmlar uchun yuqori chegara


@dataclass
class Shape:
    kind: str  # "circle" | "box"
    text: str
    conf: float
    rect: tuple[int, int, int, int]  # x, y, w, h (ishchi rasmda)
    chars: list[np.ndarray] = field(default_factory=list, repr=False)  # har bir belgi kesmasi (siyoh=255)
    char_confs: list[float] = field(default_factory=list)


@dataclass
class Item:
    problem: Shape
    answer: Shape | None


@dataclass
class PageResult:
    width: int  # ishchi rasm o'lchami
    height: int
    items: list[Item]
    shapes: list[Shape]

    def to_json(self) -> dict:
        def rect(s: Shape | None):
            if s is None:
                return None
            x, y, w, h = s.rect
            return {"x": x / self.width, "y": y / self.height, "w": w / self.width, "h": h / self.height}

        return {
            "width": self.width,
            "height": self.height,
            "items": [
                {
                    "problem": it.problem.text,
                    "problem_conf": round(it.problem.conf, 3),
                    "answer": it.answer.text if it.answer else None,
                    "answer_conf": round(it.answer.conf, 3) if it.answer else 0.0,
                    "answer_char_confs": [round(c, 3) for c in it.answer.char_confs] if it.answer else [],
                    "circle": rect(it.problem),
                    "box": rect(it.answer),
                }
                for it in self.items
            ],
            # bog'lanmay qolgan to'rtburchaklar (tekshiruvchi ko'rishi uchun)
            "orphan_boxes": [
                {"answer": s.text, "conf": round(s.conf, 3), "box": rect(s)}
                for s in self.shapes
                if s.kind == "box" and all(it.answer is not s for it in self.items)
            ],
        }


# ------------------------------------------------------------------ bosqichlar


def prepare(img: np.ndarray) -> np.ndarray:
    """Rasmni ishchi o'lchamga keltiradi (kenglik 1000 px)."""
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    elif img.shape[2] == 4:
        img = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
    h, w = img.shape[:2]
    scale = WORK_WIDTH / w
    if h * scale > MAX_SIDE * 1.5:
        scale = MAX_SIDE * 1.5 / h
    interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    return cv2.resize(img, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=interp)


def ink_mask(img: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # yorug'likni tekislash: fonni katta blur bilan topib bo'lish
    bg = cv2.medianBlur(cv2.resize(gray, None, fx=0.25, fy=0.25), 21)
    bg = cv2.resize(bg, (gray.shape[1], gray.shape[0]))
    norm = cv2.divide(gray, bg, scale=255)
    _, mask = cv2.threshold(norm, 170, 255, cv2.THRESH_BINARY_INV)
    # katak chiziqlari: butun sahifa bo'ylab cho'zilgan uzun chiziqlarni olib tashlash
    for k in [(160, 1), (1, 160)]:
        lines = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, k))
        mask = cv2.subtract(mask, lines)
    return cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))


def classify_shape(cnt: np.ndarray) -> str | None:
    area = cv2.contourArea(cnt)
    peri = cv2.arcLength(cnt, True)
    if area < 1500 or peri == 0:
        return None
    _, _, w, h = cv2.boundingRect(cnt)
    if w > 400 or h > 200:
        return None
    hull = cv2.convexHull(cnt)
    solidity = area / max(cv2.contourArea(hull), 1)
    rect_fill = area / (w * h)
    approx = cv2.approxPolyDP(hull, 0.04 * cv2.arcLength(hull, True), True)
    if solidity < 0.85:
        return None
    if len(approx) == 4 and rect_fill > 0.8:
        return "box"
    if rect_fill < 0.84:  # ellips to'rtburchakning ~78% ini egallaydi
        return "circle"
    return None


def char_crops(mask: np.ndarray, cnt: np.ndarray) -> list[np.ndarray]:
    """Shakl ichidagi belgilar, chapdan o'ngga (chegara chizig'i kesib tashlanadi)."""
    inner = np.zeros_like(mask)
    cv2.drawContours(inner, [cnt], -1, 255, -1)
    inner = cv2.erode(inner, np.ones((13, 13), np.uint8))
    content = cv2.bitwise_and(mask, inner)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(content)
    parts = sorted((i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 25), key=lambda i: stats[i, cv2.CC_STAT_LEFT])
    out = []
    for i in parts:
        x, y, w, h = stats[i, :4]
        out.append(((labels[y : y + h, x : x + w] == i) * 255).astype(np.uint8))
    return out


def recognize(crops: list[np.ndarray], model: DigitModel) -> tuple[str, list[float]]:
    vecs = [normalize(c) for c in crops]
    keep = [v for v in vecs if v is not None]
    if not keep:
        return "", []
    p = model.predict_proba(np.stack(keep))
    return "".join(CLASSES[int(i)] for i in p.argmax(1)), [float(m) for m in p.max(1)]


def read_page(image: np.ndarray, model: DigitModel | None = None) -> PageResult:
    """BGR (yoki kulrang) rasmni o'qiydi. Natija koordinatalari ishchi rasmga nisbatan."""
    model = model or default_model()
    img = prepare(image)
    mask = ink_mask(img)
    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))  # chiziqdagi uzilishlarni ulash
    cnts, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    shapes: list[Shape] = []
    for c in cnts:
        kind = classify_shape(c)
        if not kind:
            continue
        crops = char_crops(mask, c)
        text, confs = recognize(crops, model)
        if text:
            shapes.append(Shape(kind, text, min(confs), cv2.boundingRect(c), crops, confs))

    boxes = [s for s in shapes if s.kind == "box"]
    items: list[Item] = []
    used: set[int] = set()
    for c in sorted((s for s in shapes if s.kind == "circle"), key=lambda s: s.rect[1]):
        cx, cy = c.rect[0] + c.rect[2] / 2, c.rect[1] + c.rect[3] / 2
        row = [b for b in boxes if id(b) not in used and abs(b.rect[1] + b.rect[3] / 2 - cy) < 70 and b.rect[0] > cx]
        best = min(row, key=lambda b: b.rect[0], default=None)
        if best is not None:
            used.add(id(best))
        items.append(Item(c, best))

    h, w = img.shape[:2]
    return PageResult(w, h, items, shapes)


def decode_image(data: bytes) -> np.ndarray | None:
    """JPEG/PNG/WebP baytlarini BGR rasmga (EXIF burilishi hisobga olinadi)."""
    arr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img
