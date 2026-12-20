"""API: tanish -> tuzatish -> kalit -> baholash."""

from pathlib import Path

import cv2
import pytest
from fastapi.testclient import TestClient

from app.database.db import Database, set_db
from tests.conftest import needs_models

REAL = Path(__file__).resolve().parents[1] / "fixtures" / "real" / "real_01.jpg"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    from app import config
    monkeypatch.setattr(config.SETTINGS, "data_dir", tmp_path, raising=False) if False else None
    object.__setattr__(config.SETTINGS, "data_dir", tmp_path)
    set_db(Database(":memory:"))
    from app.main import app
    return TestClient(app)


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and "classical_ml" in r.json()["modes"]


def test_validation_errors(client):
    r = client.post("/api/recognize", files={"file": ("a.txt", b"hello", "text/plain")})
    assert r.status_code == 415
    r = client.post("/api/recognize", files={"file": ("a.jpg", b"not an image", "image/jpeg")})
    assert r.status_code == 422
    ok, buf = cv2.imencode(".png", (255 * (cv2.getGaussianKernel(600, 50) @ cv2.getGaussianKernel(600, 50).T)).astype("uint8"))
    r = client.post("/api/recognize", files={"file": ("a.png", buf.tobytes(), "image/png")}, data={"expected_question_count": "101"})
    assert r.status_code == 422
    r = client.post("/api/answer-keys", json={"answers": {"1": "E"}})
    assert r.status_code == 422
    assert client.get("/api/scans/nope").status_code == 404


@needs_models
def test_full_flow(client):
    if not REAL.exists():
        pytest.skip("haqiqiy surat yo'q")
    with open(REAL, "rb") as f:
        r = client.post("/api/recognize", files={"file": ("p.jpg", f, "image/jpeg")},
                        data={"expected_question_count": "10", "recognition_mode": "classical_ml", "debug": "true"})
    assert r.status_code == 200, r.text
    res = r.json()
    sid = res["scan_id"]
    assert res["answers"] and all(len(a["bounding_box"]) == 4 for a in res["answers"])
    assert client.get(f"/api/scans/{sid}/annotated").headers["content-type"] == "image/jpeg"
    assert client.get(f"/api/scans/{sid}/crops/{res['answers'][0]['pair_id']}").status_code == 200

    key = client.post("/api/answer-keys", json={"name": "k", "answers": {str(i + 1): a for i, a in enumerate("DBCADABCAD")}}).json()
    g = client.post(f"/api/scans/{sid}/grade", json={"answer_key_id": key["id"]}).json()
    unresolved = [a for a in res["answers"] if a["status"] != "accepted"]
    assert g["final"] == (not unresolved and not res["missing_questions"]) or g["final"] is False

    # hamma shubhali juftliklarni rad etib, qo'lda to'g'ri javob qo'shamiz
    truth = dict(enumerate("DBCADABCAD", start=1))
    corr = [{"action": "reject", "pair_id": a["pair_id"]} for a in res["answers"]
            if a["status"] != "accepted" or truth.get(a["question"]) != a["answer"]]
    kept = {a["question"] for a in res["answers"] if a["status"] == "accepted" and truth.get(a["question"]) == a["answer"]}
    corr += [{"action": "add", "question": q, "answer": truth[q]} for q in truth if q not in kept]
    assert client.post(f"/api/scans/{sid}/corrections", json={"corrections": corr}).status_code == 200
    g = client.post(f"/api/scans/{sid}/grade", json={"answer_key_id": key["id"]}).json()
    assert g["final"] is True and g["percentage"] == 100.0
    assert client.get(f"/api/scans/{sid}/result").json()["percentage"] == 100.0
    # xom natija o'zgarmagan
    assert client.get(f"/api/scans/{sid}").json()["raw"]["answers"] == res["answers"]
