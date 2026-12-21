"""Brauzer generatori yaratgan PDF: determinizm, burchak belgilari, QR va doirachalar maket bilan mos.

web/scripts/blank-pdf.mjs orqali haqiqiy generator kodi (pdf.ts) ishlatiladi, PDF PyMuPDF bilan
rasmga aylantiriladi va OpenCV bilan tekshiriladi.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np
import pytest

from app.omr import sheet_layout as SL

WEB = Path(__file__).resolve().parents[4] / "web"
SCRIPT = WEB / "scripts" / "blank-pdf.mjs"

fitz = pytest.importorskip("pymupdf")


def content(q, o, var, id_, s=None, name=None):
    return {
        "meta": {"v": 1, "t": "tK7P2Q", "q": q, "o": o, "var": var, "s": s, "id": id_},
        "title": "Algebra: kasrlar",
        "className": "8-B",
        "subject": "Matematika",
        "studentName": name,
    }


JOBS = [
    {"name": "a4x1_named_50q5o", "paper": "A4", "per": 1, "blanks": [content(50, 5, 2, 0, "s-8b-01", "Madina Yusupova")]},
    {"name": "a4x2_shared_30q4o", "paper": "A4", "per": 2, "blanks": [content(30, 4, 1, 1), content(30, 4, 2, 1)]},
    {"name": "a4x4_named_20q4o", "paper": "A4", "per": 4, "blanks": [content(20, 4, 0, 0, f"s-{i}", f"O'quvchi {i}") for i in range(4)]},
    {"name": "a5x1_shared_10q3o", "paper": "A5", "per": 1, "blanks": [content(10, 3, 0, 1)]},
]


@pytest.fixture(scope="module")
def pdfs(tmp_path_factory):
    node = shutil.which("node")
    if not node or not (WEB / "node_modules" / "pdf-lib").exists():
        pytest.skip("node yoki web/node_modules yo'q")
    out = tmp_path_factory.mktemp("pdf")
    res = subprocess.run([node, str(SCRIPT), str(out), json.dumps(JOBS)], cwd=WEB, capture_output=True, text=True, timeout=180)
    assert res.returncode == 0, res.stderr
    return out, {r["name"]: r for r in json.loads(res.stdout)}


def raster(path: Path, dpi=200) -> np.ndarray:
    doc = fitz.open(path)
    pix = doc[0].get_pixmap(dpi=dpi, colorspace=fitz.csGRAY)
    return np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width).copy()


def detect(img):
    det = cv2.aruco.ArucoDetector(cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50))
    corners, ids, _ = det.detectMarkers(img)
    if ids is None:
        return []
    return [(int(i), c[0].mean(axis=0)) for c, i in zip(corners, ids.flatten())]


def group_blanks(found, per):
    """Har bir 0-ID belgidan boshlab eng yaqin 1, 2, 3 ni oladi (bir varaqda bir nechta blank)."""
    by_id = {k: [p for i, p in found if i == k] for k in range(4)}
    groups = []
    for tl in by_id[0]:
        g = [tl]
        for k in (1, 2, 3):
            cands = [p for p in by_id[k] if p[0] >= tl[0] - 5 and p[1] >= tl[1] - 5]
            g.append(min(cands, key=lambda p: np.linalg.norm(p - tl)))
        groups.append(np.array(g, np.float32))
    assert len(groups) == per
    return groups


def test_pdf_is_deterministic(pdfs):
    _, rep = pdfs
    assert all(r["deterministic"] for r in rep.values())


@pytest.mark.parametrize("job", JOBS, ids=[j["name"] for j in JOBS])
def test_markers_qr_and_bubbles_match_layout(pdfs, job):
    out, _ = pdfs
    img = raster(out / f"{job['name']}.pdf")
    found = detect(img)
    assert len(found) == 4 * job["per"], f"{len(found)} ta belgi topildi"
    groups = group_blanks(found, job["per"])
    qr = cv2.QRCodeDetector()
    for g, blank in zip(sorted(groups, key=lambda g: (round(g[0][1] / 50), g[0][0])), job["blanks"]):
        meta = blank["meta"]
        # gomografiya: normal (0..1) -> rasm
        H = cv2.getPerspectiveTransform(np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]), g)
        l = SL.sheet_layout(meta["v"], meta["q"], meta["o"], meta["var"], meta["id"])
        # QR: maketdagi joydan kesib o'qiladi
        q = l.qr
        nx = lambda x: (x - l.m) / l.dx  # noqa: E731
        ny = lambda y: (y - l.m) / l.dy  # noqa: E731
        # QR maydoni to'g'rilanib kattalashtiriladi (skaner ham shunday qiladi)
        qb = [(nx(q["x"]), ny(q["y"])), (nx(q["x"] + q["size"]), ny(q["y"])), (nx(q["x"] + q["size"]), ny(q["y"] + q["size"])), (nx(q["x"]), ny(q["y"] + q["size"]))]
        src = cv2.perspectiveTransform(np.float32([qb]), H)[0]
        M = cv2.getPerspectiveTransform(src, np.float32([[20, 20], [380, 20], [380, 380], [20, 380]]))
        crop = cv2.warpPerspective(img, M, (400, 400), flags=cv2.INTER_CUBIC, borderValue=255)
        text, *_ = qr.detectAndDecode(crop)
        assert json.loads(text) == meta
        # doirachalar: markazdan r masofada konturning qora halqasi, markazda (harf atrofida) oq
        px_per_unit = np.linalg.norm(g[1] - g[0])
        for b in l.bubbles + l.idBubbles:
            cx, cy = cv2.perspectiveTransform(np.float32([[[b.cx, b.cy]]]), H)[0][0]
            r = b.r * px_per_unit
            ring = [img[int(round(cy + r * np.sin(a))), int(round(cx + r * np.cos(a)))] for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
            assert np.mean(np.array(ring) < 128) > 0.6, f"{b} konturi joyida emas"
            # chop etilgan harf och kulrang: qora deb hisoblanmaydi
            inner = img[int(cy - r * 0.6) : int(cy + r * 0.6), int(cx - r * 0.6) : int(cx + r * 0.6)]
            assert inner.min() > 140, f"{b} ichida qora piksel bor"
