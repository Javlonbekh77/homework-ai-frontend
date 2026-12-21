"""Jonli test tekshiruvi: o'qish, ramkalarni asl kadrga qaytarish, sifat belgilari, endpointlar.

backend/ ichidan: python -m pytest app/omr/tests/test_live_test.py -q
"""

from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import omr_live
from app.omr import eval_test, live_test, omr_v2, testsheet
from app.omr import router as lab

PW = "sinov-parol"
REAL = Path(__file__).resolve().parent / "real_test"


def iou(a, b):
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - ix * iy
    return ix * iy / u if u > 0 else 0.0


def norm(box, W, H):
    return [box[0] / W, box[1] / H, box[2] / W, box[3] / H]


# ------------------------------------------------------------ o'qish va ramkalar


@pytest.mark.parametrize("seed,kw", [(1, {}), (4, {"rotate": 12}), (7, {"rotate": -15}), (9, {"scale": 0.5}),
                                     (11, {"rotate": 8, "scale": 0.6})])
def test_boxes_on_original_frame(seed, kw):
    """Burilgan/kichraytirilgan suratda ham harf ramkasi asl suratdagi haqiqiy harf ustida turadi."""
    page, key, rows = testsheet.make_sheet(seed)
    img, truth = testsheet.photo(page, rows, seed, **kw)
    H, W = img.shape[:2]
    res = live_test.read_frame(img, len(key))
    assert len(res["rows"]) == len(key)
    for r, t in zip(res["rows"], truth):
        assert iou(r["letter_box"], norm(t["letter_box"], W, H)) > 0.6, (r, t)
        # qator ramkasi harf ramkasini o'z ichiga oladi
        rb, lb = r["row_box"], r["letter_box"]
        assert rb[0] <= lb[0] + 1e-3 and rb[2] >= lb[2] - 1e-3
    got = "".join(r["letter"] for r in res["rows"])
    assert sum(g == k for g, k in zip(got, key)) >= 9


def test_numbers_read_with_cnn():
    page, key, rows = testsheet.make_sheet(2)
    img, _ = testsheet.photo(page, rows, 2)
    res = live_test.read_frame(img, len(key))
    nums = [r["number_read"] for r in res["rows"]]
    assert sum(n == i + 1 for i, n in enumerate(nums)) >= 9
    assert all(0 <= r["number_conf"] <= 1 and 0 <= r["letter_conf"] <= 1 for r in res["rows"])


def test_synthetic_accuracy_not_below_v1():
    """Qabul mezoni: jonli o'quvchi test_reader_v1 dan past emas va harflar >= 95%."""
    results = eval_test.run_synthetic(8)
    for name, (live, v1) in results.items():
        assert live.letters_ok / live.letters >= 0.95, name
        assert live.letters_ok >= v1.letters_ok, name


def test_global_cell_untouched():
    """Jonli o'qish omr_v2.C ni o'zgartirmaydi: lab (C=40) bilan bir vaqtda ishlay oladi."""
    page, key, rows = testsheet.make_sheet(0)
    live_test.read_frame(page, 10)
    assert omr_v2.C == 40


def test_quality_flags():
    page, key, rows = testsheet.make_sheet(3)
    img, _ = testsheet.photo(page, rows, 3)
    ok = live_test.read_frame(img, 10)["quality"]
    assert ok == {"blur": False, "dark": False, "too_far": False}
    assert live_test.read_frame(cv2.GaussianBlur(img, (0, 0), 4), 10)["quality"]["blur"]
    assert live_test.read_frame((img * 0.22).astype(np.uint8), 10)["quality"]["dark"]
    canvas = np.full((1280, 960, 3), (70, 80, 90), np.uint8)
    small = cv2.resize(img, None, fx=0.3, fy=0.3)
    canvas[400 : 400 + small.shape[0], 300 : 300 + small.shape[1]] = small
    far = live_test.read_frame(canvas, 10)
    assert far["quality"]["too_far"] and not far["rows"]


def test_empty_frame_has_no_rows():
    res = live_test.read_frame(np.full((960, 720, 3), 128, np.uint8), 10)
    assert res["rows"] == [] and not res["page_found"]


def test_by_question_trusts_confident_number():
    """O'quvchi 3-savolni tashlab ketsa: 3-qatordagi "4 b" 4-savolga yoziladi."""
    rows = [{"number_read": 1, "number_conf": 0.99, "letter": "a"},
            {"number_read": 2, "number_conf": 0.99, "letter": "c"},
            {"number_read": 4, "number_conf": 0.95, "letter": "b"}]
    assert eval_test.by_question(rows, 4) == ["a", "c", None, "b"]


# ------------------------------------------------------------ haqiqiy suratlar (bo'lsa)

real_photos = sorted(REAL.glob("*.jpg")) if REAL.exists() else []


@pytest.mark.skipif(not real_photos, reason="tests/real_test/ da hali surat yo'q")
@pytest.mark.parametrize("path", real_photos, ids=lambda p: p.name)
def test_real_boxes_survive_rotation_and_downscale(path):
    """Haqiqiy suratni burib/kichraytirsak, topilgan ramkalar o'girilgan holda o'sha joyga tushadi."""
    img = cv2.imread(str(path))
    s = 1280 / max(img.shape[:2])
    img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    H, W = img.shape[:2]
    base = live_test.read_frame(img)["rows"]
    assert base, "asl suratda qator topilmadi"
    for ang, sc in ((10, 1.0), (-8, 0.6)):
        R = cv2.getRotationMatrix2D((W / 2, H / 2), ang, sc)
        var = cv2.warpAffine(img, R, (W, H), borderValue=(90, 90, 90))
        rows = live_test.read_frame(var)["rows"]
        assert len(rows) == len(base)
        Rinv = cv2.invertAffineTransform(R)
        for a, b in zip(base, rows):
            x0, y0, x1, y1 = np.array(b["letter_box"]) * [W, H, W, H]
            pts = np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) @ Rinv[:, :2].T + Rinv[:, 2]
            back = [*(pts.min(0) / [W, H]), *(pts.max(0) / [W, H])]
            assert iou(a["letter_box"], back) > 0.4


# ------------------------------------------------------------ endpointlar


@pytest.fixture()
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("LAB_PASSWORD", PW)
    monkeypatch.setattr(omr_live, "RESULTS_FILE", tmp_path / "results.json")
    lab._failures.clear()
    omr_live._hits.clear()
    app = FastAPI()
    app.include_router(omr_live.router, prefix="/api")
    return TestClient(app)


def frame_jpeg(seed=5):
    page, key, rows = testsheet.make_sheet(seed)
    img, _ = testsheet.photo(page, rows, seed)
    ok, enc = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 70])
    return enc.tobytes(), key


def test_read_frame_requires_password(client):
    data, _ = frame_jpeg()
    r = client.post("/api/omr/test/read-frame", files={"frame": ("f.jpg", data, "image/jpeg")})
    assert r.status_code == 401


def test_read_frame_ok(client):
    data, key = frame_jpeg()
    r = client.post("/api/omr/test/read-frame", headers={"X-Lab-Password": PW},
                    files={"frame": ("f.jpg", data, "image/jpeg")}, data={"expected_count": "10"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"page_found", "quality", "rows", "ms", "model"}  # model: standart "v2" (handwriting_v2)
    assert body["model"] == "v2"
    assert len(body["rows"]) == 10
    row = body["rows"][0]
    # v2: solishtirish uchun eski o'qilgan qiymatlar "v1" da
    assert set(row) == {"index", "number_read", "number_conf", "letter", "letter_conf", "letter_box", "row_box", "v1"}
    assert all(0 <= v <= 1 for v in row["letter_box"] + row["row_box"])
    assert body["ms"] < 300


def test_read_frame_too_big(client):
    r = client.post("/api/omr/test/read-frame", headers={"X-Lab-Password": PW},
                    files={"frame": ("f.jpg", b"\xff" * (2 * 1024 * 1024 + 10), "image/jpeg")})
    assert r.status_code == 413


def test_read_frame_rate_limit(client):
    h = {"X-Lab-Password": PW}
    codes = [client.post("/api/omr/test/read-frame", headers=h, files={"frame": ("f.jpg", b"not-an-image", "image/jpeg")}).status_code
             for _ in range(7)]
    assert codes[:5] == [415] * 5 and 429 in codes[5:]


def test_results_saved_and_replaced(client):
    h = {"X-Lab-Password": PW}
    body = {"test_id": "t1", "student_id": "s1", "score": 8, "total": 10, "grade": 4,
            "answers": [{"q": 1, "read": "a", "final": "a", "correct": True},
                        {"q": 2, "read": "b", "final": "c", "corrected": True, "correct": False}]}
    assert client.post("/api/omr/test/results", headers=h, json=body).status_code == 200
    r = client.post("/api/omr/test/results", headers=h, json={**body, "score": 9})
    assert r.json()["saved"] == 1  # o'sha o'quvchi qayta tekshirildi: eskisi almashtirildi
    assert client.post("/api/omr/test/results", headers=h, json={**body, "score": 11}).status_code == 422
    assert client.post("/api/omr/test/results", headers=h,
                       json={**body, "answers": [{"q": 1, "final": "e"}]}).status_code == 422
