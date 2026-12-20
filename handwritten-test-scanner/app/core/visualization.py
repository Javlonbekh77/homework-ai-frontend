"""Debug va natija rasmlari. Yakuniy rasm (09) asl rasm koordinatalarida chiziladi."""

from __future__ import annotations

import cv2
import numpy as np

from app.core.glyph import Glyph
from app.core.preprocessing import Transform
from app.core.semantic_validation import Validation

BLUE = (220, 120, 30)
GREEN = (60, 170, 40)
YELLOW = (0, 190, 240)
RED = (40, 40, 220)
GRAY = (150, 150, 150)
STATUS_COLOR = {"accepted": GREEN, "needs_review": YELLOW, "duplicate": YELLOW}


def _scale(img: np.ndarray) -> float:
    return max(img.shape[:2]) / 1600


def _label(img: np.ndarray, text: str, x: float, y: float, color: tuple[int, int, int], s: float) -> None:
    fs, th = 0.6 * s, max(1, int(round(1.6 * s)))
    (tw, tht), base = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, fs, th)
    x, y = int(x), int(max(tht + 4, y))
    cv2.rectangle(img, (x, y - tht - base - 2), (x + tw + 4, y + 2), color, -1)
    cv2.putText(img, text, (x + 2, y - base), cv2.FONT_HERSHEY_SIMPLEX, fs, (255, 255, 255), th, cv2.LINE_AA)


def _rect(img, box, color, s, thick=2.0):
    x0, y0, x1, y1 = (int(round(v)) for v in box)
    cv2.rectangle(img, (x0, y0), (x1, y1), color, max(1, int(round(thick * s))))


def components(work: np.ndarray, glyphs: list[Glyph]) -> np.ndarray:
    out = work.copy()
    s = _scale(out)
    for g in glyphs:
        _rect(out, g.box, GRAY if g.separator else BLUE, s, 1.5)
        top = max(zip("0123456789ABCD", g.p), key=lambda t: t[1])
        _label(out, f"{top[0]} {top[1]:.2f}", g.x0, g.y0 - 2, GRAY if g.separator else BLUE, s * 0.8)
    return out


def groups(work: np.ndarray, v: Validation) -> np.ndarray:
    out = work.copy()
    s = _scale(out)
    for p in v.answers:
        _rect(out, p.number_box, (200, 60, 160), s)
        _label(out, p.question_text or "?", p.number_box[0], p.number_box[1] - 2, (200, 60, 160), s)
        _rect(out, p.letter_box, BLUE, s)
    return out


def associations(work: np.ndarray, v: Validation, glyphs: list[Glyph]) -> np.ndarray:
    out = work.copy()
    s = _scale(out)
    for p in v.answers:
        color = STATUS_COLOR.get(p.status, RED)
        a = ((p.number_box[0] + p.number_box[2]) / 2, (p.number_box[1] + p.number_box[3]) / 2)
        b = ((p.letter_box[0] + p.letter_box[2]) / 2, (p.letter_box[1] + p.letter_box[3]) / 2)
        cv2.line(out, tuple(int(t) for t in a), tuple(int(t) for t in b), color, max(1, int(3 * s)), cv2.LINE_AA)
        _label(out, f"#{p.pair_id}", p.box[0], p.box[3] + 18 * s, color, s * 0.7)
    by_id = {g.id: g for g in glyphs}
    for u in v.unmatched:
        _rect(out, by_id[u.glyph_id].box, RED, s, 1.0)
    return out


def final(original: np.ndarray, v: Validation, T: Transform) -> np.ndarray:
    out = original.copy()
    s = _scale(out)
    for p in v.answers:
        color = STATUS_COLOR.get(p.status, RED)
        _rect(out, T.box_to_original(p.box), color, s, 2.5)
        x0, y0, _, _ = T.box_to_original(p.box)
        q = p.question if p.question is not None else p.question_text + "?"
        _label(out, f"{q}:{p.answer} {p.overall_score:.2f}", x0, y0 - 4, color, s)
    for u in v.unmatched:
        _rect(out, T.box_to_original(u.box), RED, s, 1.2)
    return out
