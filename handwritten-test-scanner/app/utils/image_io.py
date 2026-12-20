"""Rasmni o'qish va tekshirish (EXIF burilishi bilan)."""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import SETTINGS

Image.MAX_IMAGE_PIXELS = SETTINGS.max_pixels


class ImageError(ValueError):
    """Foydalanuvchiga ko'rsatiladigan tushunarli xato."""


def decode_image(data: bytes) -> np.ndarray:
    """Baytlar -> BGR uint8. EXIF bo'yicha buriladi (telefon suratlari ko'pincha yon tomonga yotgan)."""
    if not data:
        raise ImageError("Bo'sh fayl")
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in {"JPEG", "PNG", "WEBP", "MPO", "BMP", "TIFF"}:
                raise ImageError(f"Qo'llab-quvvatlanmaydigan format: {im.format}")
            im = ImageOps.exif_transpose(im)
            rgb = np.asarray(im.convert("RGB"))
    except (UnidentifiedImageError, OSError) as exc:
        raise ImageError("Rasmni o'qib bo'lmadi (JPEG, PNG yoki WebP yuboring)") from exc
    except Image.DecompressionBombError as exc:
        raise ImageError("Rasm juda katta") from exc
    img = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    if max(img.shape[:2]) < SETTINGS.preprocess.min_long_side:
        raise ImageError(f"Rasm juda kichik (uzun tomoni kamida {SETTINGS.preprocess.min_long_side} px bo'lsin)")
    return img


def read_image(path: str) -> np.ndarray:
    with open(path, "rb") as f:
        return decode_image(f.read())


def encode_png(img: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise ImageError("PNG ga o'girib bo'lmadi")
    return buf.tobytes()
