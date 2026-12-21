"""Sinov: daftar namunalari bilan sozlangan qo'lyozma modeli (models/handwriting_v2.onnx).

Jonli o'qish (live_test.read_frame) qatorlar, savol raqami va harf joylarini odatdagidek topadi.
Bu modul esa shu ramkalar ichidagi belgilarni qayta o'qiydi:
  * siyoh niqobi: rang bo'yicha (ko'k/binafsha ruchka), katak chiziqlari va qizil hoshiya chiqarib tashlanadi;
  * harf ramkasidagi siyoh -> 14 sinfli CNN, faqat a-d (joy qoidasi);
  * savol raqami o'zgarmaydi (eski CNN): sinovda yangi model raqamda foyda bermadi.
Siyoh topilmasa (masalan qora ruchka yoki qalam), o'sha qator eski natijasida qoladi.
O'qitish va o'lchovlar: experiments/notebook_samples/ (report.md).
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from .digits import normalize

MODEL_PATH = Path(__file__).parent / "models" / "handwriting_v2.onnx"
CLASSES = "0123456789abcd"
DILATE = 2  # o'qitishdagi bilan bir xil


@lru_cache(maxsize=1)
def _session():
    if not MODEL_PATH.exists():
        return None
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    s = ort.InferenceSession(str(MODEL_PATH), opts, providers=["CPUExecutionProvider"])
    return s, s.get_inputs()[0].name


def available() -> bool:
    return _session() is not None


def ink_mask(bgr: np.ndarray) -> np.ndarray:
    img = bgr.astype(np.float32)
    k = max(31, (min(img.shape[:2]) // 12) | 1)
    bg = cv2.medianBlur(bgr, k).astype(np.float32) + 1.0
    flat = np.clip(img / bg, 0, 1.2)
    b, g, r = flat[..., 0], flat[..., 1], flat[..., 2]
    dark = 1.0 - (b + g + r) / 3.0
    purple = 1.0 - g / ((b + r) / 2.0 + 1e-3)
    blueish = b > r * 0.85
    strong = ((purple > 0.12) & (dark > 0.10) & blueish).astype(np.uint8)
    strong = cv2.morphologyEx(strong, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    weak = (((dark > 0.13) & (purple > 0.02)) | ((purple > 0.07) & (dark > 0.05))).astype(np.uint8)
    weak = cv2.bitwise_or(weak, strong)
    h, w = weak.shape
    gl = cv2.morphologyEx(weak, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(3, w // 30), 1)))
    gl |= cv2.morphologyEx(weak, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(3, h // 30))))
    weak = np.where((gl > 0) & (strong == 0), 0, weak).astype(np.uint8)
    n, lab = cv2.connectedComponents(weak, connectivity=8)
    keep = np.zeros(n, bool)
    keep[np.unique(lab[strong > 0])] = True
    keep[0] = False
    return cv2.medianBlur(keep[lab].astype(np.uint8) * 255, 3)


def _classify(masks: list[np.ndarray], role: str) -> list[tuple[str, float]]:
    sess, name = _session()
    xs = []
    for m in masks:
        m = cv2.dilate(m, np.ones((DILATE, DILATE), np.uint8))
        x = normalize(m)
        xs.append(np.zeros((28, 28), np.float32) if x is None else x)
    z = sess.run(None, {name: np.stack(xs)[:, None].astype(np.float32)})[0]
    if role == "digit":
        z[:, 10:] = -1e9
    else:
        z[:, :10] = -1e9
    p = np.exp(z - z.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return [(CLASSES[int(k)], float(p[i, k])) for i, k in enumerate(p.argmax(1))]


def _components(mask: np.ndarray, min_h: int) -> list[tuple[int, int, int, int]]:
    n, _, st, _ = cv2.connectedComponentsWithStats(mask, 8)
    boxes = [tuple(int(v) for v in st[i, :4]) for i in range(1, n) if max(st[i, 2], st[i, 3]) >= min_h and st[i, 4] >= 8]
    # ustma-ust (bir ustundagi) bo'laklarni birlashtirish: "4", "7" ning ajralgan chizig'i
    boxes.sort()
    out: list[list[int]] = []
    for x, y, w, h in boxes:
        if out:
            px, py, pw, ph = out[-1]
            ov = min(px + pw, x + w) - max(px, x)
            if ov > 0.5 * min(pw, w):
                nx, ny = min(px, x), min(py, y)
                out[-1] = [nx, ny, max(px + pw, x + w) - nx, max(py + ph, y + h) - ny]
                continue
        out.append([x, y, w, h])
    return [tuple(b) for b in out]


def _crop(mask: np.ndarray, box, W: int, H: int, pad: float = 0.12):
    x0, y0, x1, y1 = box
    px, py = (x1 - x0) * pad, (y1 - y0) * pad
    a, b = int(max(0, (x0 - px) * W)), int(max(0, (y0 - py) * H))
    c, d = int(min(W, (x1 + px) * W)), int(min(H, (y1 + py) * H))
    return mask[b:d, a:c] if d > b and c > a else None


def _read_letter(mask: np.ndarray, box, W: int, H: int) -> tuple[str, float] | None:
    """Harf ramkasidagi eng katta siyoh bo'lagini o'qiydi: (harf, ishonch)."""
    lm = _crop(mask, box, W, H)
    if lm is None or not lm.any():
        return None
    comps = _components(lm, max(4, int((box[3] - box[1]) * H * 0.35)))
    if not comps:
        return None
    x, y, w, h = max(comps, key=lambda b: b[2] * b[3])
    (ch, cf), = _classify([lm[y : y + h, x : x + w]], "letter")
    return ch, round(cf, 3)


def reread_pairs(img: np.ndarray, result: dict) -> dict:
    """/lab/omr/test-sheet natijasi (pairs) uchun: harflarni yangi model bilan qayta o'qiydi."""
    result["model"] = "v2"
    if not result.get("pairs") or not available():
        return result
    H, W = img.shape[:2]
    mask = ink_mask(img)
    for p in result["pairs"]:
        p["v1_letter"] = p.get("letter")
        r = _read_letter(mask, p["letter_box"], W, H)
        if r is not None:
            p["letter"], p["letter_conf"] = r
            p["by"] = "v2"
    return result


def reread(frame: np.ndarray, result: dict) -> dict:
    """live_test.read_frame natijasidagi qatorlarni yangi model bilan qayta o'qiydi (joyida o'zgartiradi)."""
    result["model"] = "v2"
    if not result.get("rows") or not available():
        return result
    H, W = frame.shape[:2]
    mask = ink_mask(frame)
    for row in result["rows"]:
        row["v1"] = {"number_read": row.get("number_read"), "letter": row.get("letter")}
        lb, rb = row.get("letter_box"), row.get("row_box")
        if not lb or not rb:
            continue
        r = _read_letter(mask, lb, W, H)
        if r is not None:
            row["letter"], row["letter_conf"] = r
        # savol raqami eski usulda qoladi: sinovda (report.md) yangi model raqamda foyda bermadi,
        # xatolar asosan tegib turgan raqamlarni ajratishdan
    return result
