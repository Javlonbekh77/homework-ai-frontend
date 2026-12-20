"""reader.py (omr_v2 + CNN): asl suratdagi ramka, ichki yozuv maskasi va "x=" prefiksi."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import proto  # noqa: E402

from app.omr import reader  # noqa: E402


def _ink(img: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return (gray < 140).astype(np.uint8)


def _on_ring(outline: np.ndarray, ink: np.ndarray, radius: int = 6) -> float:
    """Ramka chizig'ining qancha qismi suratdagi halqa siyohiga yaqin."""
    near = cv2.dilate(ink, np.ones((2 * radius + 1, 2 * radius + 1), np.uint8))
    pts = []
    for a, b in zip(outline, np.roll(outline, -1, 0)):
        for t in np.linspace(0, 1, 12, endpoint=False):
            pts.append(a + (b - a) * t)
    pts = np.clip(np.round(pts).astype(int), 0, [ink.shape[1] - 1, ink.shape[0] - 1])
    return float(near[pts[:, 1], pts[:, 0]].mean())


@pytest.mark.parametrize("seed", [2, 5, 9])
def test_outline_follows_ring_after_perspective(seed):
    page, _, spots = proto.make_page(seed)
    photo, M = proto.photo_effects(page, seed)
    res = reader.read_page(photo)
    ink = _ink(photo)
    scores = [_on_ring(s.outline, ink) for it in res.items for s in (it.problem, it.answer) if s is not None]
    assert scores and np.mean(scores) > 0.85
    # ramka haqiqiy doira markazini o'z ichiga oladi (perspektivadan keyin ham)
    for t in spots:
        c = cv2.perspectiveTransform(np.float32([[t["circle"]]]), M)[0, 0]
        assert any(cv2.pointPolygonTest(it.problem.outline.astype(np.float32), (float(c[0]), float(c[1])), False) >= 0
                   for it in res.items), t["q"]


def _page_with_prefix(seed: int, prefix: str):
    rng = np.random.default_rng(seed)
    H, W = 500, 1000
    page = np.full((H, W, 3), (246, 250, 252), np.uint8)
    for x in range(0, W, 40):
        cv2.line(page, (x, 0), (x, H), proto.GRID, 1)
    for y in range(0, H, 40):
        cv2.line(page, (0, y), (W, y), proto.GRID, 1)
    y = 200
    x_end = proto.write_number(page, rng, "7", 70, y, 34)
    proto.hand_ellipse(page, rng, (70 + x_end) // 2, y + 17, 40, 30)
    x = 560
    if "x" in prefix:  # qo'lda "x"
        cv2.line(page, (x, y + 8), (x + 22, y + 34), proto.INK, 3, cv2.LINE_AA)
        cv2.line(page, (x + 22, y + 8), (x, y + 34), proto.INK, 3, cv2.LINE_AA)
        x += 34
    cv2.line(page, (x, y + 14), (x + 24, y + 14), proto.INK, 3, cv2.LINE_AA)  # "="
    cv2.line(page, (x, y + 26), (x + 24, y + 26), proto.INK, 3, cv2.LINE_AA)
    x_end = proto.write_number(page, rng, "25", x + 36, y, 36)
    proto.hand_box(page, rng, 540, y - 16, x_end + 16, y + 52)
    return page


@pytest.mark.parametrize("seed", [1, 9, 12])
@pytest.mark.parametrize("prefix", ["x=", "="])
def test_prefix_dropped(prefix, seed):
    res = reader.read_page(_page_with_prefix(seed, prefix))
    assert len(res.items) == 1 and res.items[0].answer is not None
    ans = res.items[0].answer
    assert ans.text == "25"
    assert ans.prefix == len(prefix)
    # ichki yozuv maskasida halqa yo'q: chetlari bo'sh
    m = ans.ink
    assert m.size and m[:2].sum() == 0 and m[-2:].sum() == 0 and m[:, :2].sum() == 0 and m[:, -2:].sum() == 0


@pytest.mark.xfail(strict=True, reason="ma'lum cheklov: omr_v2 4 katakdan uzun to'g'ri chiziqni katak deb o'chiradi, "
                   "keng to'rtburchakning tepa chizig'i yo'qoladi va halqa yopiq topilmaydi")
def test_wide_box_with_straight_top_edge():
    res = reader.read_page(_page_with_prefix(3, "x="))
    assert res.items[0].answer is not None and res.items[0].answer.text == "25"
