"""Belgi kesmasini bir xil o'lchamga keltirish: nisbat saqlanadi, chetlarga bo'sh joy qo'shiladi."""

from __future__ import annotations

import cv2
import numpy as np

from app.config import SETTINGS


def normalize_char(mask: np.ndarray, size: int = SETTINGS.segmentation.normalized_size, pad: int = 3) -> np.ndarray:
    """Siyoh > 0 bo'lgan kesma -> size x size float32 [0..1].

    Belgi cho'zilmaydi: uzun tomoni (size - 2*pad) ga keltiriladi, kalta tomoni o'z nisbatida qoladi
    ("1" ingichka bo'lib qoladi, "c" dumaloq). Ramka markazi bo'yicha joylanadi.
    """
    ys, xs = np.nonzero(mask > 0)
    out = np.zeros((size, size), np.float32)
    if len(xs) == 0:
        return out
    crop = (mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1] > 0).astype(np.float32)
    h, w = crop.shape
    inner = size - 2 * pad
    s = inner / max(h, w)
    nh, nw = max(1, round(h * s)), max(1, round(w * s))
    small = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA)
    oy, ox = (size - nh) // 2, (size - nw) // 2
    out[oy : oy + nh, ox : ox + nw] = small
    mx = out.max()
    return out / mx if mx > 0 else out


def to_uint8(norm: np.ndarray) -> np.ndarray:
    return (np.clip(norm, 0, 1) * 255).astype(np.uint8)


def canonical_stroke(norm: np.ndarray, width: int = 2) -> np.ndarray:
    """Chiziq qalinligini bir xil qilish: skelet -> bir xil qalinlikka kengaytirish.

    Ruchka, telefon o'lchami va dataset (EMNIST) qalinliklari har xil; skelet ularni bir xil ko'rinishga keltiradi.
    """
    from skimage.morphology import skeletonize

    b = norm > 0.35
    if not b.any():
        return norm
    sk = skeletonize(b).astype(np.uint8)
    out = cv2.dilate(sk, np.ones((width, width), np.uint8)).astype(np.float32)
    return cv2.GaussianBlur(out, (3, 3), 0.6)


def prepare_char(mask: np.ndarray) -> np.ndarray:
    """Tanish uchun yagona kirish: nisbatni saqlab 32x32 ga + chiziq qalinligini tekislash."""
    return canonical_stroke(normalize_char(mask))
