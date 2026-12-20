import cv2
import numpy as np

from app.core.grid_removal import estimate_grid
from app.core.image_quality import assess
from app.core.normalization import normalize_char
from app.core.preprocessing import preprocess


def grid_page(cell=40, ink=(150, 60, 25), w=1200, h=1400):
    img = np.full((h, w, 3), 240, np.uint8)
    for v in range(0, w, cell):
        cv2.line(img, (v, 0), (v, h), (205, 180, 150), 1)
    for v in range(0, h, cell):
        cv2.line(img, (0, v), (w, v), (205, 180, 150), 1)
    # katak chizig'i ustiga tushgan tik chiziq ("1") va "7"
    x = 5 * cell
    cv2.line(img, (x, 200), (x, 260), ink, 5)
    cv2.line(img, (400, 200), (440, 200), ink, 5)
    cv2.line(img, (440, 200), (415, 262), ink, 5)
    return img


def test_grid_period_found():
    img = grid_page(cell=40)
    dark = 255 - cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    cell, _ = estimate_grid(dark)
    assert cell is not None and abs(cell - 40) < 3


def test_strokes_on_grid_lines_preserved():
    p = preprocess(grid_page(cell=40))
    m = p.masks[1]
    # ishchi masshtab: 1400 -> 2000
    s = 2000 / 1400
    ys, xs = int(230 * s), int(200 * s)
    assert m[ys - 3 : ys + 3, xs - 6 : xs + 6].any(), "katak ustidagi '1' chizig'i o'chib ketdi"
    # katakning o'zi (siyohsiz joyda) maskada qolmasligi kerak
    assert m[int(800 * s), :].mean() < 5


def test_rotation_corrected():
    img = grid_page()
    M = cv2.getRotationMatrix2D((600, 700), 7, 1.0)
    rot = cv2.warpAffine(img, M, (1200, 1400), borderValue=(240, 240, 240))
    p = preprocess(rot)
    assert abs(abs(p.rotation_deg) - 7) < 1.0


def test_normalize_keeps_aspect():
    m = np.zeros((100, 10), np.uint8)
    m[:, :] = 255
    n = normalize_char(m)
    cols = (n > 0.3).any(0).sum()
    assert cols <= 6  # "1" kvadratga cho'zilmaydi


def test_quality_flags():
    dark = np.full((800, 800, 3), 30, np.uint8)
    assert assess(dark).too_dark
    blur = cv2.GaussianBlur(grid_page(), (31, 31), 12)
    assert assess(blur).blurry
