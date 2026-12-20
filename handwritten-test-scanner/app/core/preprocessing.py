"""Tasvirni tayyorlash: masshtab -> hujjat chegarasi/perspektiva -> burilish -> yorug'lik -> siyoh maskasi.

Hamma geometrik o'zgarishlar bitta 3x3 matritsada (asl -> ishchi) yig'iladi, shuning uchun istalgan
natija koordinatasi `Transform.to_original` bilan asl rasmga aniq qaytariladi. Asl rasm o'zgartirilmaydi.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

import cv2
import numpy as np

from app.config import SETTINGS, PreprocessConfig
from app.core.grid_removal import GridInfo, separate_ink
from app.utils.debug import NULL, DebugSink

log = logging.getLogger("hts.preprocess")


@dataclass
class Transform:
    """Asl rasm -> ishchi rasm gomografiyasi."""

    H: np.ndarray = field(default_factory=lambda: np.eye(3))

    def then(self, M: np.ndarray) -> "Transform":
        M3 = M if M.shape == (3, 3) else np.vstack([M, [0, 0, 1]])
        return Transform(M3 @ self.H)

    def to_original(self, pts: np.ndarray) -> np.ndarray:
        p = np.asarray(pts, np.float64).reshape(-1, 1, 2)
        return cv2.perspectiveTransform(p, np.linalg.inv(self.H)).reshape(-1, 2)

    def box_to_original(self, box: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
        """[x0, y0, x1, y1] ishchi -> asl rasmda o'rab olgan to'rtburchak."""
        x0, y0, x1, y1 = box
        p = self.to_original(np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]))
        return float(p[:, 0].min()), float(p[:, 1].min()), float(p[:, 0].max()), float(p[:, 1].max())


@dataclass
class Prepared:
    original: np.ndarray
    corrected: np.ndarray  # ishchi rang rasm (to'g'rilangan)
    darkness: np.ndarray  # 0 = qog'oz, 255 = eng qora (yorug'lik tekislangan)
    masks: list[np.ndarray]  # siyoh maskasi variantlari (katak olib tashlangan)
    transform: Transform
    grid: GridInfo
    page_found: bool
    rotation_deg: float
    notes: list[str] = field(default_factory=list)


def find_document(img: np.ndarray, cfg: PreprocessConfig) -> tuple[np.ndarray, tuple[int, int]] | None:
    """Eng katta yorug' to'rtburchak (sahifa). Topilsa: (to'g'rilash gomografiyasi, (eni, bo'yi)), aks holda None."""
    s = 800 / max(img.shape[:2])
    small = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    v = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2HSV)[..., 2], (9, 9), 0)
    _, bright = cv2.threshold(v, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bright = cv2.morphologyEx(bright, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    cnts, _ = cv2.findContours(bright, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return None
    c = max(cnts, key=cv2.contourArea)
    frac = cv2.contourArea(c) / (small.shape[0] * small.shape[1])
    if not cfg.page_min_area <= frac <= cfg.page_max_area:
        return None
    quad = None
    for eps in (0.02, 0.03, 0.05, 0.08):
        ap = cv2.approxPolyDP(cv2.convexHull(c), eps * cv2.arcLength(c, True), True)
        if len(ap) == 4:
            quad = ap.reshape(4, 2).astype(np.float32) / s
            break
    if quad is None or not cv2.isContourConvex(quad.astype(np.int32)):
        return None
    if cv2.contourArea(quad) < 0.8 * cv2.contourArea(c) / s**2:
        return None  # to'rtburchak sahifani yaxshi tasvirlamaydi - ishonchsiz
    sm, df = quad.sum(1), np.diff(quad, axis=1).ravel()
    tl, br, tr, bl = quad[np.argmin(sm)], quad[np.argmax(sm)], quad[np.argmin(df)], quad[np.argmax(df)]
    w = float(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    h = float(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    P = cv2.getPerspectiveTransform(np.float32([tl, tr, br, bl]), np.float32([[0, 0], [w, 0], [w, h], [0, h]]))
    return P, (int(round(w)), int(round(h)))


def estimate_rotation(gray: np.ndarray, cfg: PreprocessConfig) -> float:
    """Katak/chiziqlar yoki yozuv qatorlari bo'yicha qiyshiqlik burchagi (gradus)."""
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 30, 90)
    min_len = int(0.15 * min(gray.shape))
    lines = cv2.HoughLinesP(edges, 1, np.pi / 720, threshold=120, minLineLength=min_len, maxLineGap=10)
    if lines is None:
        return 0.0
    angles = []
    for x1, y1, x2, y2 in lines.reshape(-1, 4):
        a = np.degrees(np.arctan2(y2 - y1, x2 - x1))
        a = (a + 45) % 90 - 45  # yotiq va tik chiziqlar bitta burchakka keltiriladi
        if abs(a) <= cfg.rotation_max_deg:
            angles.append(a)
    if len(angles) < 4:
        return 0.0
    return float(np.median(angles))


def normalize_illumination(gray: np.ndarray, cfg: PreprocessConfig) -> np.ndarray:
    """Soya va notekis yorug'likni olib tashlaydi. Qaytadi: qoralik (0 = qog'oz)."""
    k = max(15, int(max(gray.shape) * cfg.background_kernel_frac) | 1)
    bg = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    bg = cv2.medianBlur(bg, 21)
    norm = cv2.divide(gray, bg, scale=255)
    darkness = 255 - norm
    return cv2.GaussianBlur(darkness, (3, 3), 0)


def preprocess(img: np.ndarray, cfg: PreprocessConfig = SETTINGS.preprocess, debug: DebugSink = NULL,
               margins: tuple[float, ...] = (0.15, 0.3, 0.5)) -> Prepared:
    original = img
    debug.save("01_original", original)
    notes: list[str] = []

    # 1) ishchi o'lcham
    s = cfg.work_long_side / max(img.shape[:2])
    s = min(s, 2.0)
    T = Transform().then(np.array([[s, 0, 0], [0, s, 0]], np.float64))
    work = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)

    # 2) hujjat chegarasi va perspektiva
    doc = find_document(work, cfg)
    page_found = doc is not None
    if doc is not None:
        P, size = doc
        work = cv2.warpPerspective(work, P, size, flags=cv2.INTER_CUBIC)
        T = T.then(P)
        notes.append("sahifa chegarasi topildi va perspektiva to'g'rilandi")

    # 3) burilish
    gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
    ang = estimate_rotation(gray, cfg)
    if abs(ang) >= cfg.rotation_min_deg:
        h, w = gray.shape
        R = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1.0)
        work = cv2.warpAffine(work, R, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
        T = T.then(R)
        notes.append(f"burilish to'g'rilandi: {ang:.1f}°")
    debug.save("02_corrected", work)

    # 4) yorug'lik va siyoh
    darkness = normalize_illumination(gray, cfg)
    loose = (darkness > np.percentile(darkness, 50) + 10).astype(np.uint8) * 255
    debug.save("03_ink_mask", loose)
    masks, lines, grid = separate_ink(darkness, margins, cfg.grid_line_min_cells)
    removed = cv2.cvtColor(loose, cv2.COLOR_GRAY2BGR)
    removed[lines > 0] = (0, 0, 255)
    debug.save("04_grid_removed", removed)
    debug.save("05_binary", masks[len(masks) // 2])
    if grid.cell_px:
        notes.append(f"katak qadami ~{grid.cell_px:.0f}px" + (" (chiziqli daftar)" if grid.rows_only else ""))
    else:
        notes.append("katak topilmadi (oq qog'oz)")
    log.info("preprocess: page=%s rot=%.1f cell=%s", page_found, ang, grid.cell_px)
    return Prepared(original=original, corrected=work, darkness=darkness, masks=masks, transform=T, grid=grid,
                    page_found=page_found, rotation_deg=round(ang if abs(ang) >= cfg.rotation_min_deg else 0.0, 2), notes=notes)

