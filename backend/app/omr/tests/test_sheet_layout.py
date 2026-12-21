"""Yagona maket spetsifikatsiyasi: Python va TypeScript versiyalari aynan bir xil natija beradi."""

from __future__ import annotations

import itertools
import json
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np
import pytest

from app.omr import sheet_layout as SL

WEB = Path(__file__).resolve().parents[4] / "web"
DUMP = WEB / "scripts" / "layout-dump.mjs"

VALID = [
    [v, q, o, var, id_]
    for v, q, o, var, id_ in itertools.product(SL.LAYOUT_VERSIONS, range(SL.Q_MIN, SL.Q_MAX + 1), range(SL.O_MIN, SL.O_MAX + 1), (0, 3), (0, 1))
]
INVALID = [[3, 20, 4, 0, 0], [0, 20, 4, 0, 0], [1, 4, 4, 0, 0], [1, 51, 4, 0, 0], [1, 20, 1, 0, 0], [1, 20, 6, 0, 0], [1, 20, 4, 5, 0], [1, 20, 4, 0, 2]]


def py_dump(case):
    try:
        return SL.sheet_layout(*case).to_dict()
    except SL.LayoutError as e:
        return {"error": str(e)}


@pytest.fixture(scope="module")
def ts_dump():
    node = shutil.which("node")
    if not node or not (WEB / "node_modules" / "rolldown").exists():
        pytest.skip("node yoki web/node_modules yo'q")
    out = subprocess.run([node, str(DUMP), json.dumps(VALID + INVALID)], cwd=WEB, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_ts_and_python_layouts_identical(ts_dump):
    assert len(ts_dump["layouts"]) == len(VALID + INVALID)
    mismatches = []
    for case, ts in zip(VALID + INVALID, ts_dump["layouts"]):
        py = py_dump(case)
        if py != ts:
            mismatches.append(case)
    assert not mismatches, f"{len(mismatches)} ta mos kelmadi, masalan {mismatches[:3]}"


def test_ts_aruco_bits_match_python(ts_dump):
    assert [[list(r) for r in SL.ARUCO_BITS[i]] for i in range(4)] == ts_dump["aruco"]


def test_aruco_bits_match_opencv():
    d = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
    for i in range(4):
        img = cv2.aruco.generateImageMarker(d, i, 6)
        bits = tuple(tuple(int(v > 0) for v in row[1:5]) for row in img[1:5])
        assert bits == SL.ARUCO_BITS[i]


def test_markers_drawn_from_bits_are_detected():
    """Bit naqshidan chizilgan belgilar cv2.aruco tomonidan to'g'ri ID bilan topiladi."""
    W = 700
    H = int(W * SL.V1["height"])
    img = np.full((H, W), 255, np.uint8)
    size = int(SL.V1["marker"] * W)
    for i, (cx, cy) in enumerate(SL.marker_centers_physical()):
        cells = np.zeros((6, 6), np.uint8)
        cells[1:5, 1:5] = np.array(SL.ARUCO_BITS[i], np.uint8) * 255
        m = cv2.resize(cells, (size, size), interpolation=cv2.INTER_NEAREST)
        x, y = int(cx * W - size / 2), int(cy * W - size / 2)
        img[y : y + size, x : x + size] = m
    det = cv2.aruco.ArucoDetector(cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50))
    corners, ids, _ = det.detectMarkers(img)
    assert ids is not None and sorted(ids.flatten().tolist()) == [0, 1, 2, 3]
    for c, i in zip(corners, ids.flatten()):
        mx, my = c[0].mean(axis=0)
        ex, ey = SL.marker_centers_physical()[i]
        assert abs(mx - ex * W) < 2 and abs(my - ey * W) < 2


@pytest.mark.parametrize("case", VALID[::7])
def test_geometry_is_sane(case):
    l = SL.sheet_layout(*case)
    q, o = case[1], case[2]
    assert len(l.bubbles) == q * o
    assert sorted({b.question for b in l.bubbles}) == list(range(1, q + 1))
    # hamma doirachalar belgilar ichida
    for b in l.bubbles + l.idBubbles:
        assert 0 < b.cx < 1 and 0 < b.cy < 1
    # bir qatordagi doirachalar ustma-ust tushmaydi
    by_q = {}
    for b in l.bubbles:
        by_q.setdefault(b.question, []).append(b)
    for bs in by_q.values():
        xs = sorted(b.cx for b in bs)
        assert all(x2 - x1 > 2 * bs[0].r for x1, x2 in zip(xs, xs[1:]))
    # qatorlar orasida ham
    ys = sorted({b.cy for b in l.bubbles})
    r_y = l.bubbles[0].r * l.dx / l.dy
    assert all(y2 - y1 > 2 * r_y for y1, y2 in zip(ys, ys[1:]))


def test_min_bubble_size_rules():
    # A4, 50 savol, 5 variant: yetarli; A6 da 4 mm dan kichik bo'lib qoladi
    l = SL.sheet_layout(1, 50, 5, 0, 0)
    assert SL.min_bubble_diameter_mm(l, 210) >= SL.MIN_BUBBLE_MM
    assert SL.min_bubble_diameter_mm(l, 105) < SL.MIN_BUBBLE_MM
    # A6 (bir varaqqa 4 ta), 20 savol, 4 variant, umumiy blank: ruxsat
    assert SL.min_bubble_diameter_mm(SL.sheet_layout(1, 20, 4, 0, 1), 105) >= SL.MIN_BUBBLE_MM


def test_columns_rule():
    assert SL.sheet_layout(1, 15, 4, 0, 0).columns == 1
    assert SL.sheet_layout(1, 16, 4, 0, 0).columns == 2
    assert SL.sheet_layout(1, 30, 4, 0, 0).columns == 2
    assert SL.sheet_layout(1, 31, 4, 0, 0).columns == 3


def test_invalid_meta_rejected():
    for case in INVALID:
        with pytest.raises(SL.LayoutError):
            SL.sheet_layout(*case)


A6_MM = 210 / 2 * 0.96  # bir A4 varaqqa 4 ta blank: har biri ~100.8 mm eni


def test_v2_fits_four_per_a4():
    """Ixcham v2: A4 ga 4 ta blank — 4 variantgacha 50 savol, 5 variant bilan 34 savolgacha (doiracha >= 4 mm)."""
    for q in range(SL.Q_MIN, SL.Q_MAX + 1):
        for o in (2, 3, 4):
            for id_ in (0, 1):
                l = SL.sheet_layout(2, q, o, 0, id_)
                assert SL.min_bubble_diameter_mm(l, A6_MM) >= SL.MIN_BUBBLE_MM, (q, o, id_)
    for q in range(SL.Q_MIN, 35):
        assert SL.min_bubble_diameter_mm(SL.sheet_layout(2, q, 5, 0, 1), A6_MM) >= SL.MIN_BUBBLE_MM, q


def test_v2_bigger_answer_area_than_v1():
    for q, o in [(20, 4), (30, 4), (40, 4)]:
        v1, v2 = SL.sheet_layout(1, q, o, 0, 1), SL.sheet_layout(2, q, o, 0, 1)
        assert v2.bubbles[0].r > v1.bubbles[0].r


def test_v2_header_does_not_overlap():
    V = SL.V2
    qr_left = V["contentRight"] - V["qrSize"]
    l = SL.sheet_layout(2, 20, 4, 0, 1)
    # jurnal raqami bloki QR'dan chapda, ajratuvchi chiziqdan yuqorida
    for b in l.idBubbles:
        x = l.m + b.cx * l.dx
        y = l.m + b.cy * l.dy
        assert x + V["idR"] < qr_left - 0.02
        assert y + V["idR"] < V["dividerY"]
    # javoblar ajratuvchidan pastda, pastki belgilardan yuqorida
    marker_top = V["height"] - V["quiet"] - V["marker"]
    for b in l.bubbles:
        y = l.m + b.cy * l.dy
        r = b.r * l.dx
        assert y - r > V["dividerY"] and y + r < marker_top


def test_v2_columns_rule():
    assert SL.sheet_layout(2, 12, 4, 0, 0).columns == 1
    assert SL.sheet_layout(2, 13, 4, 0, 0).columns == 2
    assert SL.sheet_layout(2, 34, 4, 0, 0).columns == 2
    assert SL.sheet_layout(2, 35, 4, 0, 0).columns == 3
