"""Sintetik test to'plami: blank generatori (web/src/features/omr-sheet/pdf.ts) va skanerni
(bubble_sheet_reader.py) bir-biriga qarshi sinash.

  1. Haqiqiy generator kodi bilan har xil sozlamalarda PDF yaratiladi (node orqali) va rasmga aylantiriladi.
  2. Doirachalar qo'lda bo'yalgandek bo'yaladi: notekis doira, ruchka va qalam, chetidan chiqib ketgan;
     bo'sh, ikkita belgilangan, yarim bo'yalgan, belgi qo'yilgan (✓), o'chirib qayta bo'yalgan holatlar.
  3. Telefon suratiga o'xshatiladi: perspektiva (±25°), burilish (±180°), masshtab (blank kadrning
     25-100%), soya, xiralik, shovqin, JPEG, qog'oz egilishi.
  4. Har bir rasm uchun kutilgan natija yoziladi.

Ishlatish:
  python -m app.omr.tests.synth_sheets --n 600 --out /tmp/synth --eval
  python -m app.omr.tests.synth_sheets --scale-suite 60 --out /tmp/synth_scale --eval
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from app.omr import sheet_layout as SL

WEB = Path(__file__).resolve().parents[4] / "web"
PDF_SCRIPT = WEB / "scripts" / "blank-pdf.mjs"

PAPERS = {"A4": (210.0, 297.0), "A5": (148.0, 210.0)}
FILL = 0.96
FRAME_LONG = 1280


# ---------------------------------------------------------------- sahifa joylashuvi (page.ts bilan bir xil)

def page_plan(paper: str, per: int, shrink: float = 1.0):
    pw, ph = PAPERS[paper]
    if per == 2:
        pw, ph = ph, pw
    cols = 1 if per == 1 else 2
    rows = 2 if per == 4 else 1
    cw, ch = pw / cols, ph / rows
    bw = min(cw * FILL, ch * FILL / SL.V1["height"])
    bh = bw * SL.V1["height"]
    cells = []
    for r in range(rows):
        for c in range(cols):
            x, y = c * cw + (cw - bw) / 2, r * ch + (ch - bh) / 2
            # printer kichraytirishi: hammasi varaq markaziga nisbatan
            cells.append(((x - pw / 2) * shrink + pw / 2, (y - ph / 2) * shrink + ph / 2, bw * shrink))
    return pw, ph, cells


def question_limit(bw_mm: float, v: int = SL.CURRENT_VERSION) -> int:
    if v == 2:
        return 50 if bw_mm >= 95 else 0
    return 50 if bw_mm >= 190 else 30 if bw_mm >= 135 else 20 if bw_mm >= 95 else 0


# ---------------------------------------------------------------- PDF

@dataclass(frozen=True)
class Config:
    paper: str
    per: int
    q: int
    o: int
    id: int  # 1 = umumiy blank (jurnal raqami bloki)
    variants: int

    @property
    def name(self) -> str:
        return f"{self.paper}x{self.per}_q{self.q}_o{self.o}_id{self.id}_v{self.variants}"


def blank_content(cfg: Config, i: int) -> dict:
    var = (i % cfg.variants) + 1 if cfg.variants > 1 else 0
    named = cfg.id == 0
    return {
        "meta": {"v": SL.CURRENT_VERSION, "t": "SYN" + hashlib.md5(cfg.name.encode()).hexdigest()[:3].upper(), "q": cfg.q, "o": cfg.o, "var": var, "s": f"s{i + 1:02d}" if named else None, "id": cfg.id},
        "title": "Sinov testi",
        "className": "8-B",
        "subject": "Matematika",
        "studentName": f"O'quvchi {i + 1}" if named else None,
    }


def build_pdfs(configs: list[Config], cache: Path) -> dict[Config, Path]:
    cache.mkdir(parents=True, exist_ok=True)
    need = [c for c in configs if not (cache / f"{c.name}.pdf").exists()]
    if need:
        node = shutil.which("node")
        if not node:
            raise RuntimeError("node topilmadi: PDF generatori uchun kerak")
        jobs = [{"name": c.name, "paper": c.paper, "per": c.per, "blanks": [blank_content(c, i) for i in range(c.per)]} for c in need]
        for k in range(0, len(jobs), 40):
            res = subprocess.run([node, str(PDF_SCRIPT), str(cache), json.dumps(jobs[k : k + 40])], cwd=WEB, capture_output=True, text=True, timeout=600)
            if res.returncode != 0:
                raise RuntimeError(res.stderr)
    return {c: cache / f"{c.name}.pdf" for c in configs}


_RASTER: dict[tuple[str, int], np.ndarray] = {}


def raster(pdf: Path, dpi: int) -> np.ndarray:
    key = (str(pdf), dpi)
    if key not in _RASTER:
        import pymupdf

        doc = pymupdf.open(pdf)
        pix = doc[0].get_pixmap(dpi=dpi, colorspace=pymupdf.csRGB)
        img = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3)
        _RASTER[key] = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
        if len(_RASTER) > 60:
            _RASTER.pop(next(iter(_RASTER)))
    return _RASTER[key].copy()


# ---------------------------------------------------------------- bo'yash

def _blob(rng, cx, cy, r, n=28, rough=0.08):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    rad = r * (1 + rng.normal(0, rough, n))
    rad = np.convolve(np.r_[rad[-2:], rad, rad[:2]], np.ones(5) / 5, "valid")
    sx, sy = rng.uniform(0.9, 1.1), rng.uniform(0.9, 1.1)
    return np.stack([cx + np.cos(a) * rad * sx, cy + np.sin(a) * rad * sy], 1).astype(np.int32)


def _ink(rng, tool):
    if tool == "pen":
        return rng.choice([(140, 40, 20), (40, 30, 30), (120, 50, 40), (25, 25, 25)]), 1.0
    g = int(rng.integers(60, 120))
    return (g, g, g + 5), rng.uniform(0.75, 0.95)


def _apply(img, mask, color, alpha, rng, texture):
    m = mask.astype(np.float32) / 255.0
    if texture:
        # alohida generator: rasm o'lchami asosiy ketma-ketlikka ta'sir qilmasin
        noise = np.random.default_rng(int(rng.integers(0, 2**31))).uniform(0.55, 1.0, m.shape).astype(np.float32)
        m = m * cv2.GaussianBlur(noise, (0, 0), 0.8)
    m = cv2.GaussianBlur(m, (0, 0), 0.6) * alpha
    for c in range(3):
        img[..., c] = (img[..., c] * (1 - m) + color[c] * m).astype(np.uint8)


def paint(img, rng, cx, cy, r, kind, tool):
    """kind: full | half | tick | residue"""
    mask = np.zeros(img.shape[:2], np.uint8)
    color, alpha = _ink(rng, tool)
    if kind == "full":
        rr = r * rng.uniform(0.82, 1.12)
        pts = _blob(rng, cx + rng.normal(0, r * 0.08), cy + rng.normal(0, r * 0.08), rr)
        cv2.fillPoly(mask, [pts], 255)
        if rng.random() < 0.15:  # chetidan chiqib ketgan chiziq
            a = rng.uniform(0, 2 * np.pi)
            p2 = (int(cx + np.cos(a) * r * 1.6), int(cy + np.sin(a) * r * 1.6))
            cv2.line(mask, (int(cx), int(cy)), p2, 255, max(1, int(r * 0.3)))
        if tool == "pencil" and rng.random() < 0.5:  # qalamda bo'shliqlar
            for _ in range(int(rng.integers(1, 4))):
                cv2.circle(mask, (int(cx + rng.normal(0, r * 0.4)), int(cy + rng.normal(0, r * 0.4))), max(1, int(r * rng.uniform(0.08, 0.18))), 0, -1)
    elif kind == "half":
        a = rng.uniform(0, 2 * np.pi)
        cv2.ellipse(mask, (int(cx), int(cy)), (int(r * 0.95), int(r * 0.95)), math.degrees(a), 0, 180, 255, -1)
    elif kind == "tick":
        s = r * 0.75
        if rng.random() < 0.5:
            pts = np.int32([[cx - s, cy], [cx - s * 0.2, cy + s * 0.7], [cx + s, cy - s * 0.8]])
            cv2.polylines(mask, [pts], False, 255, max(1, int(r * 0.16)))
        else:
            cv2.line(mask, (int(cx - s), int(cy - s)), (int(cx + s), int(cy + s)), 255, max(1, int(r * 0.16)))
            cv2.line(mask, (int(cx - s), int(cy + s)), (int(cx + s), int(cy - s)), 255, max(1, int(r * 0.16)))
    elif kind == "residue":  # o'chirg'ich bilan o'chirilgan qalam izi
        cv2.fillPoly(mask, [_blob(rng, cx, cy, r * 0.9)], 255)
        color, alpha = (150, 150, 150), rng.uniform(0.12, 0.25)
    _apply(img, mask, color, alpha, rng, tool == "pencil" or kind == "residue")


LETTERS = "ABCDE"


def fill_answers(img, rng, cfg: Config, cell, px_per_mm, hard: bool):
    """Bitta blankni bo'yaydi va kutilgan natijani qaytaradi."""
    l = SL.sheet_layout(SL.CURRENT_VERSION, cfg.q, cfg.o, 0, cfg.id)
    x0, y0, bw = cell
    tool = "pen" if rng.random() < 0.6 else "pencil"

    def pos(b):
        px = (x0 + (l.m + b.cx * l.dx) * bw) * px_per_mm
        py = (y0 + (l.m + b.cy * l.dy) * bw) * px_per_mm
        return px, py, b.r * l.dx * bw * px_per_mm

    by_q: dict[int, list] = {}
    for b in l.bubbles:
        by_q.setdefault(b.question, []).append(b)
    truth = []
    for q, bs in sorted(by_q.items()):
        u = rng.random()
        probs = (0.76, 0.84, 0.91, 0.95, 0.97) if hard else (0.86, 0.93, 0.97, 0.985, 0.99)
        if u < probs[0]:
            kind = "single"
        elif u < probs[1]:
            kind = "blank"
        elif u < probs[2]:
            kind = "multiple"
        elif u < probs[3]:
            kind = "half"
        elif u < probs[4]:
            kind = "tick"
        else:
            kind = "erased"
        choice = int(rng.integers(0, cfg.o))
        if kind == "single":
            paint(img, rng, *pos(bs[choice]), "full", tool)
            truth.append({"q": q, "status": "single", "choice": LETTERS[choice]})
        elif kind == "blank":
            truth.append({"q": q, "status": "blank", "choice": None})
        elif kind == "multiple":
            other = (choice + 1 + int(rng.integers(0, cfg.o - 1))) % cfg.o
            for c in (choice, other):
                paint(img, rng, *pos(bs[c]), "full", tool)
            truth.append({"q": q, "status": "multiple", "choice": None, "marked": sorted([LETTERS[choice], LETTERS[other]])})
        elif kind in ("half", "tick"):
            paint(img, rng, *pos(bs[choice]), kind, tool)
            truth.append({"q": q, "status": "unclear", "choice": None, "kind": kind})
        else:  # o'chirilgan eski javob + yangi to'liq javob
            old = (choice + 1) % cfg.o
            paint(img, rng, *pos(bs[old]), "residue", "pencil")
            paint(img, rng, *pos(bs[choice]), "full", tool)
            truth.append({"q": q, "status": "single", "choice": LETTERS[choice], "kind": "erased"})
    number = None
    if cfg.id == 1:
        number = int(rng.integers(1, 36))
        for b in l.idBubbles:
            if (b.place == "tens" and b.digit == number // 10) or (b.place == "units" and b.digit == number % 10):
                paint(img, rng, *pos(b), "full", tool)
    return truth, number, tool


# ---------------------------------------------------------------- telefon surati

def _rot3(rx, ry, rz):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def camera_homography(rng, blank_quad, frame_wh, frac, tilt, rot):
    """blank_quad: sahifa rasmidagi blank burchaklari. Blankni 3D da burab, kadrga joylaydi."""
    fw, fh = frame_wh
    c = blank_quad.mean(axis=0)
    local = blank_quad - c
    R = _rot3(math.radians(rng.uniform(-tilt, tilt)), math.radians(rng.uniform(-tilt, tilt)), math.radians(rot))
    f = 1.1 * max(fw, fh)
    scale0 = 1.0 / np.abs(local).max()
    p3 = np.c_[local * scale0, np.zeros(4)] @ R.T
    p3[:, 2] += 3.0
    proj = p3[:, :2] / p3[:, 2:3] * f
    # blankning uzun tomoni kadr uzun tomonining `frac` qismi, lekin kadrga to'liq sig'sin
    span = proj.max(0) - proj.min(0)
    s = frac * max(fw, fh) / max(np.linalg.norm(proj[2] - proj[1]), np.linalg.norm(proj[3] - proj[0]), np.linalg.norm(proj[1] - proj[0]))
    s = min(s, 0.94 * fw / span[0], 0.94 * fh / span[1])
    proj = (proj - proj.min(0)) * s
    size = proj.max(0)
    room = np.maximum(0.0, np.array([fw, fh]) * 0.94 - size)
    off = np.array([fw, fh]) * 0.03 + rng.random(2) * room
    dst = (proj + off).astype(np.float32)
    return cv2.getPerspectiveTransform(blank_quad.astype(np.float32), dst)


def bend(img, rng, amp):
    h, w = img.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    lam = rng.uniform(0.8, 2.0) * w
    ph = rng.uniform(0, 2 * np.pi)
    dy = amp * h * np.sin(2 * np.pi * xs / lam + ph)
    dx = amp * 0.5 * w * np.sin(2 * np.pi * ys / (lam * 1.4) + ph)
    return cv2.remap(img, xs + dx, ys + dy, cv2.INTER_LINEAR, borderValue=(255, 255, 255))


def photo(rng, page, H, frame_wh, hard: bool):
    fw, fh = frame_wh
    bg_color = np.array([rng.integers(40, 200) for _ in range(3)], np.uint8)
    bg = np.full((fh, fw, 3), bg_color, np.uint8)
    bg = cv2.add(bg, rng.normal(0, 12, bg.shape).astype(np.int16).clip(-40, 40).astype(np.uint8))
    warped = cv2.warpPerspective(page, H, (fw, fh), flags=cv2.INTER_AREA if np.linalg.det(H[:2, :2]) < 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_TRANSPARENT, dst=bg.copy())
    img = warped.astype(np.float32)
    # yorug'lik: umumiy yorqinlik, rang tusi, soya
    img *= rng.uniform(0.7, 1.1)
    img *= np.array([rng.uniform(0.9, 1.05), rng.uniform(0.95, 1.05), rng.uniform(0.9, 1.1)])
    ys, xs = np.mgrid[0:fh, 0:fw].astype(np.float32)
    if rng.random() < (0.8 if hard else 0.5):
        a = rng.uniform(0, 2 * np.pi)
        g = (np.cos(a) * xs / fw + np.sin(a) * ys / fh)
        g = (g - g.min()) / (g.max() - g.min() + 1e-6)
        img *= (1 - rng.uniform(0.1, 0.45) * g)[..., None]
    if rng.random() < (0.5 if hard else 0.25):  # qo'l yoki telefon soyasi
        cx, cy = rng.uniform(0, fw), rng.uniform(0, fh)
        mask = np.zeros((fh, fw), np.float32)
        cv2.ellipse(mask, (int(cx), int(cy)), (int(rng.uniform(0.15, 0.4) * fw), int(rng.uniform(0.1, 0.3) * fh)), rng.uniform(0, 180), 0, 360, 1.0, -1)
        mask = cv2.GaussianBlur(mask, (0, 0), rng.uniform(20, 60))
        img *= (1 - rng.uniform(0.2, 0.5) * mask)[..., None]
    img = np.clip(img, 0, 255).astype(np.uint8)
    s = rng.uniform(0, 1.3 if hard else 0.9)
    if s > 0.3:
        img = cv2.GaussianBlur(img, (0, 0), s)
    if rng.random() < 0.15:  # ozgina qimirlash
        k = int(rng.integers(3, 6))
        kern = np.zeros((k, k), np.float32)
        kern[k // 2, :] = 1.0 / k
        M = cv2.getRotationMatrix2D((k / 2 - 0.5, k / 2 - 0.5), rng.uniform(0, 180), 1)
        kern = cv2.warpAffine(kern, M, (k, k))
        img = cv2.filter2D(img, -1, kern / max(kern.sum(), 1e-6))
    img = np.clip(img.astype(np.int16) + rng.normal(0, rng.uniform(1, 6), img.shape).astype(np.int16), 0, 255).astype(np.uint8)
    q = int(rng.integers(50, 92))
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return cv2.imdecode(buf, cv2.IMREAD_COLOR), q


# ---------------------------------------------------------------- bitta namuna

PRINT_MODES = [("A4", 1, 1.0), ("A4", 2, 1.0), ("A4", 4, 1.0), ("A5", 1, 1.0), ("A5", 2, 1.0), ("A4", 1, 0.7), ("A4", 2, 0.7)]


def random_config(rng) -> tuple[Config, float]:
    while True:
        paper, per, shrink = PRINT_MODES[int(rng.integers(0, len(PRINT_MODES)))]
        _, _, cells = page_plan(paper, per)
        limit = question_limit(cells[0][2])
        if limit == 0:
            continue
        q = int(rng.integers(5, limit + 1))
        o = int(rng.integers(2, 6))
        id_ = int(rng.random() < 0.4)
        l = SL.sheet_layout(SL.CURRENT_VERSION, q, o, 0, id_)
        if SL.min_bubble_diameter_mm(l, cells[0][2]) < SL.MIN_BUBBLE_MM:
            continue
        return Config(paper, per, q, o, id_, int(rng.integers(1, 3))), shrink


def size_group(cfg: Config, shrink: float) -> str:
    if shrink != 1.0:
        return f"{int(round(shrink * 100))}%"
    return {("A4", 1): "A4", ("A4", 2): "A5", ("A4", 4): "A6", ("A5", 1): "A5", ("A5", 2): "A6"}[(cfg.paper, cfg.per)]


def make_sample(rng, cfg: Config, shrink: float, pdf: Path, *, frac=None, hard=None, pose_seed=None, fill_seed=None) -> tuple[np.ndarray, dict]:
    hard = bool(rng.random() < 0.5) if hard is None else hard
    pw, ph, cells = page_plan(cfg.paper, cfg.per, shrink)
    target = 0 if fill_seed is not None else int(rng.integers(0, cfg.per))
    frac = float(rng.uniform(0.25, 1.0)) if frac is None else frac
    frame_wh = (FRAME_LONG, 960) if rng.random() < 0.35 else (960, FRAME_LONG)
    # rasterlash aniqligi: blank kadrdagidan ~1.4 marta katta bo'lsin
    blank_long_mm = cells[target][2] * SL.V1["height"]
    dpi = int(np.clip(frac * FRAME_LONG * 1.4 / (blank_long_mm / 25.4), 90, 320))
    dpi = int(min([100, 140, 200, 260, 320], key=lambda d: abs(d - dpi)))
    page = raster(pdf, dpi)
    if shrink != 1.0:  # printer kichraytirdi: varaq o'lchami o'sha, mazmun kichikroq
        small = cv2.resize(page, None, fx=shrink, fy=shrink, interpolation=cv2.INTER_AREA)
        canvas = np.full_like(page, 255)
        y0, x0 = (page.shape[0] - small.shape[0]) // 2, (page.shape[1] - small.shape[1]) // 2
        canvas[y0 : y0 + small.shape[0], x0 : x0 + small.shape[1]] = small
        page = canvas
    px_per_mm = page.shape[1] / pw
    truths = []
    for i, cell in enumerate(cells):
        # o'lchamlarni solishtirishda nishondagi blank har doim aynan bir xil bo'yaladi
        frng = np.random.default_rng(fill_seed) if (fill_seed is not None and i == target) else rng
        t, number, tool = fill_answers(page, frng, cfg, cell, px_per_mm, hard)
        truths.append((t, number, tool))
    if fill_seed is not None:
        rng = np.random.default_rng(fill_seed + 1)  # egilish va surat parametrlari ham bir xil
    if rng.random() < (0.6 if hard else 0.3):
        page = bend(page, rng, rng.uniform(0.001, 0.004))
    x, y, bw = cells[target]
    quad = np.float32([[x, y], [x + bw, y], [x + bw, y + bw * SL.V1["height"]], [x, y + bw * SL.V1["height"]]]) * px_per_mm
    prng = np.random.default_rng(pose_seed) if pose_seed is not None else rng
    H = camera_homography(prng, quad, frame_wh, frac, 25.0, prng.uniform(-180, 180))
    img, jpeg_q = photo(rng, page, H, frame_wh, hard)
    meta = blank_content(cfg, target)["meta"]
    mc = np.float32([[(x + px * bw) * px_per_mm, (y + py * bw) * px_per_mm] for px, py in SL.marker_centers_physical()])
    corners = cv2.perspectiveTransform(mc[None], H)[0]
    t, number, tool = truths[target]
    truth = {
        "config": cfg.name,
        "paper": cfg.paper,
        "per": cfg.per,
        "shrink": shrink,
        "size_group": size_group(cfg, shrink),
        "meta": meta,
        "frac": round(frac, 3),
        "hard": hard,
        "tool": tool,
        "jpeg": jpeg_q,
        "corners": [[float(cx) / frame_wh[0], float(cy) / frame_wh[1]] for cx, cy in corners],
        "student_number": number,
        "answers": t,
        "bubble_px": round(expected_bubble_px(meta, corners), 2),
    }
    return img, truth


def expected_bubble_px(meta: dict, corners: np.ndarray) -> float:
    """Kadrdagi doiracha diametri (eng siqilgan yo'nalish bo'yicha), piksel."""
    l = SL.sheet_layout(meta["v"], meta["q"], meta["o"], meta["var"], 0 if meta["s"] else 1)
    c = np.asarray(corners, np.float64)
    d = min(np.linalg.norm(c[0] - c[1]), np.linalg.norm(c[3] - c[2]), np.linalg.norm(c[0] - c[3]) / l.dy, np.linalg.norm(c[1] - c[2]) / l.dy)
    return 2 * l.bubbleR * d


def generate(n: int, out: Path, seed: int = 7) -> list[Path]:
    rng = np.random.default_rng(seed)
    out.mkdir(parents=True, exist_ok=True)
    plans = [random_config(rng) for _ in range(n)]
    pdfs = build_pdfs(sorted({c for c, _ in plans}, key=lambda c: c.name), out.parent / "pdf_cache")
    paths = []
    for i, (cfg, shrink) in enumerate(plans):
        img, truth = make_sample(rng, cfg, shrink, pdfs[cfg])
        p = out / f"{i:04d}.jpg"
        cv2.imwrite(str(p), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
        (out / f"{i:04d}.json").write_text(json.dumps(truth))
        paths.append(p)
    return paths


def generate_scale_suite(n: int, out: Path, seed: int = 11) -> None:
    """Bir xil javoblar va bir xil suratga olish holati, faqat chop etish o'lchami har xil:
    A4, A5, A6 va printerda 70% kichraytirilgan A4."""
    out.mkdir(parents=True, exist_ok=True)
    modes = [("A4", 1, 1.0, "A4"), ("A4", 2, 1.0, "A5"), ("A4", 4, 1.0, "A6"), ("A4", 1, 0.7, "70%")]
    cfgs = {m: Config(m[0], m[1], 20, 4, 0, 1) for m in modes}
    pdfs = build_pdfs(list(set(cfgs.values())), out.parent / "pdf_cache")
    rng0 = np.random.default_rng(seed)
    for i in range(n):
        s = int(rng0.integers(0, 2**31))
        frac = float(rng0.uniform(0.3, 1.0))
        for m in modes:
            rng = np.random.default_rng(s)  # bir xil bo'yash va surat parametrlari
            img, truth = make_sample(rng, cfgs[m], m[2], pdfs[cfgs[m]], frac=frac, hard=False, pose_seed=s, fill_seed=s)
            truth["size_group"] = m[3]
            truth["pair"] = i
            cv2.imwrite(str(out / f"{i:03d}_{m[3].replace('%', 'p')}.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
            (out / f"{i:03d}_{m[3].replace('%', 'p')}.json").write_text(json.dumps(truth))


# ---------------------------------------------------------------- baholash

def match_sheet(result: dict, truth: dict) -> dict | None:
    """Kadrda bir nechta blank bo'lsa, burchaklari kutilganiga eng yaqinini olamiz."""
    best, best_d = None, 1e9
    tc = np.array(truth["corners"])
    for s in result["sheets"]:
        d = float(np.abs(np.array(s["corners"]) - tc).max())
        if d < best_d:
            best, best_d = s, d
    return best if best_d < 0.05 else None


MIN_BUBBLE_PX = 10.0  # spetsifikatsiya: undan kichik doiracha — "Yaqinroq keling"


def evaluate(out: Path, verbose_errors: int = 15) -> dict:
    from app.omr.bubble_sheet_reader import read_frame

    files = sorted(out.glob("*.json"))
    st = {
        "images": 0, "found": 0, "qr": 0, "ms": [], "ms_max": 0.0,
        "readable": 0, "readable_found": 0, "readable_qr": 0, "small": 0, "small_found": 0, "small_flagged": 0,
        "single_total": 0, "single_ok": 0, "single_unclear": 0, "single_wrong": 0, "single_wrong_conf": 0, "single_blank": 0,
        "blank_total": 0, "blank_ok": 0, "multiple_total": 0, "multiple_ok": 0, "unclear_total": 0, "unclear_ok": 0, "unclear_wrong_single": 0,
        "wrong_confident": 0, "number_total": 0, "number_ok": 0, "number_wrong": 0,
        "by_group": {}, "by_tool": {}, "errors": [],
    }
    for jf in files:
        truth = json.loads(jf.read_text())
        img = cv2.imread(str(jf.with_suffix(".jpg")))
        st["images"] += 1
        # QR o'qilmasa skaner oldingi kadrdagi maketni ishlatadi: buni meta_hint bilan modellaymiz
        res = read_frame(img)
        sheet = match_sheet(res, truth)
        used_hint = False
        if sheet is not None and sheet.get("status") == "no_qr":
            res = read_frame(img, meta_hint=truth["meta"])
            sheet = match_sheet(res, truth)
            used_hint = True
        st["ms"].append(res["ms"])
        g = st["by_group"].setdefault(truth["size_group"], {"images": 0, "found": 0, "single": 0, "single_ok": 0})
        tl = st["by_tool"].setdefault(truth["tool"], {"single": 0, "single_ok": 0})
        g["images"] += 1
        bpx = truth.get("bubble_px") or expected_bubble_px(truth["meta"], np.array(truth["corners"]) * img.shape[1::-1])
        readable = bpx >= MIN_BUBBLE_PX
        st["readable" if readable else "small"] += 1
        if sheet is None or sheet.get("status") != "ok":
            if readable:
                st["errors"].append((jf.stem, "blank topilmadi", truth["frac"]))
            elif res["quality"].get("too_small") or res["quality"].get("no_markers") or not res["sheets"]:
                st["small_flagged"] += 1
            continue
        st["found"] += 1
        g["found"] += 1
        st["qr"] += int(not used_hint)
        if readable:
            st["readable_found"] += 1
            st["readable_qr"] += int(not used_hint)
        else:
            st["small_found"] += 1
        got = {a["q"]: a for a in sheet["answers"]}
        for t in truth["answers"]:
            a = got.get(t["q"])
            if a is None:
                continue
            if t["status"] == "single":
                st["single_total"] += 1
                g["single"] += 1
                tl["single"] += 1
                if a["status"] == "single" and a["choice"] == t["choice"]:
                    st["single_ok"] += 1
                    g["single_ok"] += 1
                    tl["single_ok"] += 1
                elif a["status"] == "single":
                    st["single_wrong"] += 1
                    st["wrong_confident"] += int(a["conf"] >= 0.6)
                    st["errors"].append((jf.stem, f"{t['q']}: kutilgan {t['choice']}, o'qildi {a['choice']} ({a['conf']}) {a['fills']}", truth["frac"]))
                elif a["status"] == "blank":
                    st["single_blank"] += 1
                    st["errors"].append((jf.stem, f"{t['q']}: kutilgan {t['choice']}, bo'sh deb o'qildi {a['fills']} {t.get('kind', '')}", truth["frac"]))
                else:
                    st["single_unclear"] += 1
            elif t["status"] == "blank":
                st["blank_total"] += 1
                st["blank_ok"] += int(a["status"] == "blank")
                if a["status"] == "single":
                    st["wrong_confident"] += int(a["conf"] >= 0.6)
                    st["errors"].append((jf.stem, f"{t['q']}: bo'sh, o'qildi {a['choice']} {a['fills']}", truth["frac"]))
            elif t["status"] == "multiple":
                st["multiple_total"] += 1
                st["multiple_ok"] += int(a["status"] == "multiple")
                if a["status"] == "single":
                    st["wrong_confident"] += int(a["conf"] >= 0.6)
                    st["errors"].append((jf.stem, f"{t['q']}: ikkita {t['marked']}, o'qildi {a['choice']} {a['fills']}", truth["frac"]))
            else:
                st["unclear_total"] += 1
                st["unclear_ok"] += int(a["status"] in ("unclear", "multiple"))
                if a["status"] == "single":
                    st["unclear_wrong_single"] += 1
                    st["errors"].append((jf.stem, f"{t['q']}: {t['kind']}, single {a['choice']} ({a['conf']}) {a['fills']}", truth["frac"]))
        if truth["student_number"] is not None:
            st["number_total"] += 1
            if sheet.get("student_number") == truth["student_number"]:
                st["number_ok"] += 1
            elif sheet.get("student_number") is not None:
                st["number_wrong"] += 1
    ms = np.array(st["ms"]) if st["ms"] else np.zeros(1)
    pct = lambda a, b: round(100 * a / b, 2) if b else None  # noqa: E731
    summary = {
        "rasmlar": st["images"],
        "blank_topildi_%": pct(st["readable_found"], st["readable"]),
        "qr_oqildi_%": pct(st["readable_qr"], st["readable_found"]),
        "barcha_kadrlarda_topildi_%": pct(st["found"], st["images"]),
        "juda_kichik_kadrlar": {"soni": st["small"], "baribir_oqildi": st["small_found"], "yaqinroq_keling_deyildi": st["small_flagged"]},
        "single_togri_%": pct(st["single_ok"], st["single_total"]),
        "single_notogri": st["single_wrong"],
        "single_noaniq_%": pct(st["single_unclear"], st["single_total"]),
        "single_bosh_deb": st["single_blank"],
        "bosh_aniqlandi_%": pct(st["blank_ok"], st["blank_total"]),
        "ikki_belgi_aniqlandi_%": pct(st["multiple_ok"], st["multiple_total"]),
        "yarim/belgi_noaniq_%": pct(st["unclear_ok"], st["unclear_total"]),
        "yarim/belgi_single_deb": st["unclear_wrong_single"],
        "notogri_ishonch_bilan": st["wrong_confident"],
        "jurnal_raqami_%": pct(st["number_ok"], st["number_total"]),
        "jurnal_raqami_notogri": st["number_wrong"],
        "ortacha_ms": round(float(ms.mean()), 1),
        "p95_ms": round(float(np.percentile(ms, 95)), 1),
        "max_ms": round(float(ms.max()), 1),
        "savollar": {"single": st["single_total"], "blank": st["blank_total"], "multiple": st["multiple_total"], "unclear": st["unclear_total"]},
        "olcham_boyicha": {k: {"topildi_%": pct(v["found"], v["images"]), "single_%": pct(v["single_ok"], v["single"]), "rasmlar": v["images"]} for k, v in sorted(st["by_group"].items())},
        "asbob_boyicha": {k: pct(v["single_ok"], v["single"]) for k, v in st["by_tool"].items()},
    }
    summary["xatolar"] = st["errors"][:verbose_errors]
    return summary


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=0)
    ap.add_argument("--scale-suite", type=int, default=0)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--eval", action="store_true")
    ap.add_argument("--errors", type=int, default=15)
    a = ap.parse_args()
    t0 = time.time()
    if a.n:
        generate(a.n, a.out, a.seed)
        print(f"{a.n} ta rasm yaratildi: {time.time() - t0:.0f} s")
    if a.scale_suite:
        generate_scale_suite(a.scale_suite, a.out, a.seed)
        print(f"{a.scale_suite}x4 ta rasm yaratildi")
    if a.eval:
        print(json.dumps(evaluate(a.out, a.errors), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
