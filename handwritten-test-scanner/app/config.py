"""Barcha chegaralar va sozlamalar bitta joyda (kodda qattiq yozilgan sonlar o'rniga).

Muhit o'zgaruvchilari `HTS_` prefiksi bilan ustidan yozadi, masalan HTS_MAX_UPLOAD_MB=12.
Nisbiy chegaralar (qo'lyozma o'lchamiga moslashadi) "median belgi balandligi" (H) yoki
"median belgi eni" (W) birligida berilgan.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _env(name: str, default):
    raw = os.getenv(f"HTS_{name}")
    if raw is None:
        return default
    return type(default)(raw)


@dataclass(frozen=True)
class PreprocessConfig:
    work_long_side: int = 2000  # ishchi rasmning uzun tomoni, px
    min_long_side: int = 500  # bundan kichik rasm rad etiladi
    page_min_area: float = 0.15  # hujjat chegarasi: kadrning shu ulushidan katta,
    page_max_area: float = 0.92  # ...va shundan kichik bo'lsa to'g'rilanadi
    rotation_min_deg: float = 0.6  # bundan kichik burilish to'g'rilanmaydi
    rotation_max_deg: float = 20.0
    background_kernel_frac: float = 0.04  # yorug'likni tekislash yadrosi, uzun tomonning ulushi
    grid_line_min_cells: float = 3.0  # katak chizig'i: kamida shuncha katak uzun to'g'ri chiziq
    ink_margin: float = 0.25  # siyoh chegarasi: katak va siyoh darajasi orasidagi joy (0..1)


@dataclass(frozen=True)
class QualityConfig:
    blur_laplacian_min: float = 25.0
    dark_median_max: int = 60
    bright_median_min: int = 245  # haddan tashqari yorug' (oqarib ketgan)
    low_contrast_std: float = 12.0


@dataclass(frozen=True)
class SegmentationConfig:
    noise_min_height: float = 0.25  # H birligida: bundan kichik bo'lak - dog'
    noise_min_area: float = 0.02  # H^2 birligida
    merge_x_overlap: float = 0.5  # bir belgining uzuq chiziqlari: eni bo'yicha ustma-ustlik
    merge_y_gap: float = 0.35  # H birligida
    split_min_aspect: float = 1.25  # eni/balandligi shundan katta bo'lsa - tegib ketgan belgilar
    normalized_size: int = 32
    line_like_aspect: float = 6.0  # juda cho'zilgan bo'lak - chiziq qoldig'i (agar uzun bo'lsa)


@dataclass(frozen=True)
class AssociationConfig:
    """Masofalar median belgi balandligi (H) birligida."""

    max_gap: float = 2.2  # raqam oxiri va harf orasidagi eng katta bo'shliq
    min_gap: float = -0.35  # biroz ustma-ust tushish ham mumkin (zich yozuv)
    digit_gap: float = 0.7  # bitta son ichidagi raqamlar orasidagi bo'shliq (kamida shuncha)
    digit_gap_max: float = 1.2  # ... va ko'pi bilan shuncha (juft bo'shlig'iga moslashadi)
    min_v_overlap: float = 0.3  # bir qatorda: balandlik bo'yicha ustma-ustlik (kichik belgi balandligiga nisbatan)
    max_baseline_diff: float = 0.8
    w_gap: float = 0.8
    w_baseline: float = 1.5
    w_role: float = 0.35  # rol narxi: -log P(harf) va -log P(raqam), har biri role_cap bilan cheklangan
    role_cap: float = 3.0  # "a" ko'pincha "9" ga o'xshaydi: tanuvchi ishonchi rolni yolg'iz hal qilmasin
    follow_penalty: float = 1.5  # harf nomzodining o'ng tomonida yaqin belgi bo'lsa (so'z oxiri emas)
    unmatched_cost: float = 3.0  # juftsiz qoldirish narxi (bundan qimmat juftlik olinmaydi)
    ambiguity_margin: float = 0.25  # ikki variant narxi shunchalik yaqin bo'lsa - noaniq
    max_digits: int = 3


@dataclass(frozen=True)
class ReviewConfig:
    """Avtomatik qabul chegaralari. Taxmin emas: scripts/calibrate_thresholds.py bilan tanlangan
    (maqsad: qabul qilinganlar aniqligi >= 99.5%). Kalibrlash hozircha sintetik sahifalarda
    (EMNIST test belgilari) qilingan; haqiqiy daftar suratlari to'plangach qayta kalibrlash kerak."""

    number_min: float = 0.5
    letter_min: float = 0.9
    association_min: float = 0.3
    segmentation_min: float = 0.5
    unreadable_max: float = 0.25


# rejimga qarab: strict_algorithm ballari boshqacha taqsimlangan, shuning uchun alohida kalibrlangan
REVIEW_BY_MODE = {
    "classical_ml": ReviewConfig(number_min=0.5, letter_min=0.9, association_min=0.3, segmentation_min=0.5),
    "strict_algorithm": ReviewConfig(number_min=0.7, letter_min=0.9, association_min=0.3, segmentation_min=0.5),
}


@dataclass(frozen=True)
class Settings:
    preprocess: PreprocessConfig = field(default_factory=PreprocessConfig)
    quality: QualityConfig = field(default_factory=QualityConfig)
    segmentation: SegmentationConfig = field(default_factory=SegmentationConfig)
    association: AssociationConfig = field(default_factory=AssociationConfig)
    review: ReviewConfig = field(default_factory=ReviewConfig)
    max_upload_mb: int = field(default_factory=lambda: _env("MAX_UPLOAD_MB", 10))
    max_pixels: int = 40_000_000
    dataset_dir: Path = field(default_factory=lambda: Path(_env("DATASET_DIR", str(ROOT / "dataset"))))
    models_dir: Path = field(default_factory=lambda: Path(_env("MODELS_DIR", str(ROOT / "models"))))
    debug_dir: Path = field(default_factory=lambda: Path(_env("DEBUG_DIR", str(ROOT / "debug"))))
    data_dir: Path = field(default_factory=lambda: Path(_env("DATA_DIR", str(ROOT / "data"))))
    db_path: Path = field(default_factory=lambda: Path(_env("DB_PATH", str(ROOT / "data" / "scanner.db"))))
    default_mode: str = field(default_factory=lambda: _env("DEFAULT_MODE", "classical_ml"))


SETTINGS = Settings()

DIGITS = "0123456789"
LETTERS = "ABCDabcd"
ANSWER_LETTERS = "ABCD"
MAX_QUESTION = 100
