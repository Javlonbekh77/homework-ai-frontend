"""Oraliq rasmlarni saqlash (01_original.png ... 09_final_annotated.png). O'chirilgan bo'lsa hech narsa qilmaydi."""

from __future__ import annotations

import logging
from pathlib import Path

import cv2
import numpy as np

log = logging.getLogger("hts")


class DebugSink:
    def __init__(self, folder: Path | None):
        self.folder = folder
        self.images: dict[str, np.ndarray] = {}
        if folder:
            folder.mkdir(parents=True, exist_ok=True)

    @property
    def enabled(self) -> bool:
        return self.folder is not None

    def save(self, name: str, img: np.ndarray) -> None:
        if not self.folder:
            return
        self.images[name] = img
        cv2.imwrite(str(self.folder / f"{name}.png"), img)
        log.debug("debug: %s", name)


NULL = DebugSink(None)
