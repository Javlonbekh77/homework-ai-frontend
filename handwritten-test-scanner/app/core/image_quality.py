"""Rasm sifatini baholash: xiralik, qorong'ilik, kontrast, o'lcham."""

from __future__ import annotations

from dataclasses import asdict, dataclass

import cv2
import numpy as np

from app.config import SETTINGS, QualityConfig


@dataclass
class QualityReport:
    width: int
    height: int
    blur_score: float  # Laplacian dispersiyasi (kichik = xira)
    median_brightness: float
    contrast: float  # yorqinlik standart og'ishi
    blurry: bool
    too_dark: bool
    overexposed: bool
    low_contrast: bool

    @property
    def ok(self) -> bool:
        return not (self.blurry or self.too_dark or self.overexposed or self.low_contrast)

    def warnings(self) -> list[str]:
        out = []
        if self.blurry:
            out.append("Rasm xira: telefonni qimirlatmay, fokus bilan qayta oling")
        if self.too_dark:
            out.append("Rasm juda qorong'i: yorug'roq joyda oling")
        if self.overexposed:
            out.append("Rasm oqarib ketgan: to'g'ridan-to'g'ri yorug'likdan qoching")
        if self.low_contrast:
            out.append("Kontrast past: yozuv fondan yaxshi ajralmayapti")
        return out

    def to_dict(self) -> dict:
        return asdict(self) | {"ok": self.ok, "warnings": self.warnings()}


def assess(img: np.ndarray, cfg: QualityConfig = SETTINGS.quality) -> QualityReport:
    """O'lchamga bog'liq bo'lmasligi uchun 1000 px gacha kichraytirilgan nusxada o'lchanadi."""
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    s = min(1.0, 1000 / max(h, w))
    small = cv2.resize(gray, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else gray
    sh, sw = small.shape
    center = small[sh // 6 : 5 * sh // 6, sw // 6 : 5 * sw // 6]
    blur = float(cv2.Laplacian(center, cv2.CV_64F).var())
    med = float(np.median(small))
    std = float(small.std())
    return QualityReport(
        width=w, height=h, blur_score=round(blur, 1), median_brightness=round(med, 1), contrast=round(std, 1),
        blurry=blur < cfg.blur_laplacian_min, too_dark=med < cfg.dark_median_max,
        overexposed=med > cfg.bright_median_min, low_contrast=std < cfg.low_contrast_std,
    )
