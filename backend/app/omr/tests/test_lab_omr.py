"""OMR lab router testlari: backend/ ichidan `python -m pytest app/omr/tests -q`."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

OMR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(OMR))  # proto.make_page uchun
import proto  # noqa: E402

from app.omr import router as lab  # noqa: E402

PW = "sinov-parol"


@pytest.fixture()
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("LAB_PASSWORD", PW)
    monkeypatch.setattr(lab, "DATA_DIR", tmp_path)
    monkeypatch.setattr(lab, "REAL_DIR", tmp_path / "real")
    lab._failures.clear()
    app = FastAPI()
    app.include_router(lab.router, prefix="/api")
    return TestClient(app)


def page_jpeg(seed=3, photo=True):
    page, truth, _ = proto.make_page(seed)
    if photo:
        page, _ = proto.photo_effects(page, seed)
    ok, enc = cv2.imencode(".jpg", page, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return enc.tobytes(), truth


def test_open_without_password(monkeypatch):
    """LAB_PASSWORD o'rnatilmagan: lab parolsiz ochiq."""
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    app = FastAPI()
    app.include_router(lab.router, prefix="/api")
    r = TestClient(app).get("/api/lab/omr/ping")
    assert r.status_code == 200


def test_test_sheet_reads_pairs(client):
    from app.omr import testsheet

    page, key, rows = testsheet.make_sheet(4)
    img, _ = testsheet.photo(page, rows, 4)
    ok, enc = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    r = client.post("/api/lab/omr/test-sheet", headers={"X-Lab-Password": PW}, files={"image": ("t.jpg", enc.tobytes(), "image/jpeg")})
    assert r.status_code == 200, r.text
    body = r.json()
    got = {p["number"]: p["letter"] for p in body["pairs"]}
    assert sum(got.get(i + 1) == key[i] for i in range(10)) >= 8
    p0 = body["pairs"][0]
    assert all(0 <= v <= 1 for v in p0["box"] + p0["letter_box"])


def test_wrong_password_and_lockout(client):
    assert client.get("/api/lab/omr/ping", headers={"x-lab-password": "x"}).status_code == 401
    assert client.get("/api/lab/omr/ping").status_code == 401
    for _ in range(9):
        client.get("/api/lab/omr/ping", headers={"x-lab-password": "x"})
    assert client.get("/api/lab/omr/ping", headers={"x-lab-password": PW}).status_code == 429


def test_read_page(client):
    total = correct = 0
    for seed in range(1, 6):
        data, truth = page_jpeg(seed)
        r = client.post("/api/lab/omr/read", headers={"x-lab-password": PW}, files={"image": ("p.jpg", data, "image/jpeg")})
        assert r.status_code == 200, r.text
        body = r.json()
        assert len(body["read_id"]) == 32
        assert len(body["items"]) == len(truth)  # har bir doira topildi
        got = {it["problem"]: it["answer"] for it in body["items"]}
        total += len(truth)
        correct += sum(got.get(q) == str(a) for q, a in truth.items())
        for it in body["items"]:
            c = it["circle"]
            assert 0 <= c["x"] <= 1 and 0 < c["w"] < 1
            assert 0 <= it["problem_conf"] <= 1
    assert correct / total >= 0.8, f"{correct}/{total}"


def test_rejects_large_and_bad_images(client, monkeypatch):
    h = {"x-lab-password": PW}
    monkeypatch.setattr(lab, "MAX_BYTES", 1000)
    r = client.post("/api/lab/omr/read", headers=h, files={"image": ("p.jpg", b"0" * 5000, "image/jpeg")})
    assert r.status_code == 413
    monkeypatch.setattr(lab, "MAX_BYTES", 10_000_000)
    assert client.post("/api/lab/omr/read", headers=h, files={"image": ("p.jpg", b"not an image", "image/jpeg")}).status_code == 415
    assert client.post("/api/lab/omr/read", headers=h, files={"image": ("p.gif", b"GIF89a", "image/gif")}).status_code == 415


def test_samples_saved_privately(client, tmp_path):
    h = {"x-lab-password": PW}
    data, truth = page_jpeg(seed=5)
    body = client.post("/api/lab/omr/read", headers=h, files={"image": ("p.jpg", data, "image/jpeg")}).json()
    items = [{"index": i, "answer": str(truth[it["problem"]]), "problem": it["problem"]}
             for i, it in enumerate(body["items"]) if it["problem"] in truth]
    r = client.post("/api/lab/omr/samples", headers=h, json={"read_id": body["read_id"], "items": items})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["saved_chars"] > 10
    files = list((tmp_path / "samples" / body["read_id"]).glob("*.png"))
    assert len(files) == res["saved_chars"]
    # noto'g'ri read_id va qiymat
    assert client.post("/api/lab/omr/samples", headers=h, json={"read_id": "0" * 32, "items": []}).status_code == 404
    assert client.post("/api/lab/omr/samples", headers=h, json={"read_id": "../etc", "items": []}).status_code == 422
    bad = client.post("/api/lab/omr/samples", headers=h, json={"read_id": body["read_id"], "items": [{"index": 0, "answer": "abc"}]}).json()
    assert bad["skipped"][0]["reason"] == "faqat butun son"


def test_training_loader_reads_samples(client, tmp_path, monkeypatch):
    from app.omr.training import train_digits

    h = {"x-lab-password": PW}
    data, truth = page_jpeg(seed=7)
    body = client.post("/api/lab/omr/read", headers=h, files={"image": ("p.jpg", data, "image/jpeg")}).json()
    items = [{"index": i, "answer": str(truth[it["problem"]])} for i, it in enumerate(body["items"]) if it["problem"] in truth]
    saved = client.post("/api/lab/omr/samples", headers=h, json={"read_id": body["read_id"], "items": items}).json()["saved_chars"]
    monkeypatch.setattr(train_digits, "SAMPLES_DIR", tmp_path / "samples")
    x, y = train_digits.load_samples()
    assert len(x) == saved and x.shape[1:] == (28, 28)


def _read(client, seed):
    data, truth = page_jpeg(seed)
    r = client.post("/api/lab/omr/read", headers=H, files={"image": ("p.jpg", data, "image/jpeg")})
    assert r.status_code == 200
    return r.json()["read_id"], truth, data


H = {"x-lab-password": PW}


def test_real_save_new_pages_variants_and_labels(client, tmp_path):
    real = tmp_path / "real"
    rid, truth, data = _read(client, 3)
    labels = [{"misol": q, "javob": str(a)} for q, a in truth.items()]
    r = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid, "page": None, "labels": labels})
    assert r.status_code == 200, r.text
    assert r.json() == {"page": 1, "file": "01_a.jpg", "added": len(labels), "updated": 0, "labels_on_page": len(labels)}
    assert (real / "01_a.jpg").read_bytes() == data  # asl surat o'zgarmasdan

    rid2, truth2, _ = _read(client, 4)
    r = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid2, "labels": [{"misol": q, "javob": str(a)} for q, a in truth2.items()]})
    assert r.json()["file"] == "02_a.jpg"

    # 1-sahifaning qayta surati: b harfi, javoblardan biri tuzatilgan, bittasi yangi
    rid3, _, _ = _read(client, 3)
    first = labels[0]
    fix = [{"misol": first["misol"], "javob": "999"}, {"misol": "77", "javob": "-5"}]
    r = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid3, "page": 1, "labels": fix})
    assert r.json()["file"] == "01_b.jpg" and r.json()["added"] == 1 and r.json()["updated"] == 1
    # o'sha o'qishni qayta saqlash yangi surat yaratmaydi
    r = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid3, "page": 2, "labels": []})
    assert r.json()["file"] == "01_b.jpg"

    pages = client.get("/api/lab/omr/real", headers=H).json()["pages"]
    assert [p["files"] for p in pages] == [["01_a.jpg", "01_b.jpg"], ["02_a.jpg"]]
    rows = lab.read_labels(real)
    assert {"sahifa": "01", "misol": first["misol"], "javob": "999"} in rows
    assert {"sahifa": "01", "misol": "77", "javob": "-5"} in rows
    assert sum(r["sahifa"] == "02" for r in rows) == len(truth2)

    thumb = client.get("/api/lab/omr/real/1/thumb", headers=H)
    assert thumb.status_code == 200 and thumb.headers["content-type"] == "image/jpeg"
    assert client.get("/api/lab/omr/real/1/thumb").status_code == 401  # parolsiz berilmaydi


def test_real_rejects_bad_input(client):
    rid, _, _ = _read(client, 3)
    bad = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid, "labels": [{"misol": "1", "javob": "x=5"}]})
    assert bad.status_code == 422
    dup = client.post("/api/lab/omr/real", headers=H, json={"read_id": rid, "labels": [{"misol": "1", "javob": "5"}, {"misol": "1", "javob": "6"}]})
    assert dup.status_code == 422
    assert client.post("/api/lab/omr/real", headers=H, json={"read_id": rid, "page": 9, "labels": []}).status_code == 404
