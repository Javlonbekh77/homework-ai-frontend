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


def test_disabled_without_password(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    app = FastAPI()
    app.include_router(lab.router, prefix="/api")
    r = TestClient(app).get("/api/lab/omr/ping")
    assert r.status_code == 503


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
