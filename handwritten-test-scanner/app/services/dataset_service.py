"""Belgilar dataseti: EMNIST (tayyor ochiq dataset) + foydalanuvchi tasdiqlagan namunalar (dataset/).

Papkalar: dataset/digits/<0-9>/*.png, dataset/letters/upper_<A-D>/*.png, dataset/letters/lower_<a-d>/*.png
(macOS fayl tizimida "a" va "A" bitta papka bo'lib qolmasligi uchun upper_/lower_ prefiksi).
Har bir namuna yonida .json: {"label", "writer", "source", "scan_id"}.
Faqat qo'lda tasdiqlangan namunalar yoziladi.
"""

from __future__ import annotations

import gzip
import json
import time
import uuid
from pathlib import Path

import cv2
import numpy as np

from app.config import SETTINGS
from app.core.normalization import prepare_char

EMNIST_DIR = Path(__import__("os").getenv("HTS_EMNIST_DIR", str(Path(__file__).resolve().parents[3] / ".." / ".emnist"))).resolve()

# tanish sinflari: 10 raqam + 4 harf (katta/kichik bitta sinf; yakuniy javob baribir katta harf)
CLASSES = list("0123456789ABCD")
CLASS_INDEX = {c: i for i, c in enumerate(CLASSES)}


def class_of(label: str) -> str:
    return label.upper()


def label_folder(label: str) -> Path:
    if label.isdigit():
        return SETTINGS.dataset_dir / "digits" / label
    return SETTINGS.dataset_dir / "letters" / (("upper_" if label.isupper() else "lower_") + label)


def save_sample(mask: np.ndarray, label: str, writer: str = "unknown", scan_id: str | None = None) -> Path:
    if len(label) != 1 or label not in "0123456789ABCDabcd":
        raise ValueError(f"Noto'g'ri belgi: {label!r}")
    folder = label_folder(label)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{int(time.time())}_{uuid.uuid4().hex[:8]}"
    cv2.imwrite(str(folder / f"{name}.png"), mask)
    (folder / f"{name}.json").write_text(json.dumps({"label": label, "writer": writer, "source": "user", "scan_id": scan_id}))
    return folder / f"{name}.png"


def load_user_samples() -> tuple[list[np.ndarray], list[str], list[str]]:
    """(32x32 tayyor kesmalar, sinflar, yozuvchilar)."""
    xs, ys, ws = [], [], []
    for png in sorted(SETTINGS.dataset_dir.glob("*/*/*.png")):
        meta_p = png.with_suffix(".json")
        meta = json.loads(meta_p.read_text()) if meta_p.exists() else {}
        label = meta.get("label") or png.parent.name.split("_")[-1]
        mask = cv2.imread(str(png), cv2.IMREAD_GRAYSCALE)
        if mask is None:
            continue
        xs.append(prepare_char(mask))
        ys.append(class_of(label))
        ws.append(meta.get("writer", "unknown"))
    return xs, ys, ws


def _idx(path: Path) -> np.ndarray:
    with gzip.open(path, "rb") as f:
        data = f.read()
    ndim = data[3]
    dims = [int.from_bytes(data[4 + 4 * i : 8 + 4 * i], "big") for i in range(ndim)]
    return np.frombuffer(data, np.uint8, offset=4 + 4 * ndim).reshape(dims)


EMNIST_MAP = {**{i: str(i) for i in range(10)}, 10: "A", 11: "B", 12: "C", 13: "D", 36: "a", 37: "b", 38: "c", 39: "d"}


def load_emnist(split: str, per_class: int, seed: int = 0, emnist_dir: Path = EMNIST_DIR) -> tuple[np.ndarray, list[str], list[str]]:
    """EMNIST byclass'dan muvozanatli tanlov. Qaytadi: (N,32,32) kesmalar, sinflar, asl belgilar.

    EMNIST'ning rasmiy train/test bo'linishi ishlatiladi (test qismi o'qitishda ishlatilmaydi).
    """
    imgs = _idx(emnist_dir / f"emnist-byclass-{split}-images-idx3-ubyte.gz")
    labels = _idx(emnist_dir / f"emnist-byclass-{split}-labels-idx1-ubyte.gz")
    rng = np.random.default_rng(seed)
    xs, ys, raw = [], [], []
    for code, ch in EMNIST_MAP.items():
        idx = np.nonzero(labels == code)[0]
        # katta va kichik harf bitta sinf: har biriga yarim kvota
        quota = per_class if ch.isdigit() else per_class // 2
        for i in rng.choice(idx, size=min(quota, len(idx)), replace=False):
            m = ((imgs[i].T > 80) * 255).astype(np.uint8)  # EMNIST rasmlari transponirlangan
            xs.append(prepare_char(m))
            ys.append(class_of(ch))
            raw.append(ch)
    return np.stack(xs), ys, raw
