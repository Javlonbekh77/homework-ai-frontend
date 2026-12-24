"""Bulut moduli testlari.

Unit qismi har doim ishlaydi. Oqim testi (kirish → sinf → qo'shilish → rasm) faqat emulyatorda:
  cd firebase && npx firebase emulators:exec --only auth,firestore \
    "../../.venv-omr/bin/python -m pytest -q ../backend/app/cloud/tests"
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.request
from datetime import datetime, timezone

import pytest

from app.cloud import r2, telegram

TOKEN = "123456:TEST-token-only-for-tests"


def signed(fields: dict) -> dict:
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    h = hmac.new(hashlib.sha256(TOKEN.encode()).digest(), check.encode(), hashlib.sha256).hexdigest()
    return {**fields, "hash": h}


def test_widget_ok():
    data = signed({"id": 42, "first_name": "Ali", "auth_date": int(time.time())})
    assert telegram.check_widget(data, TOKEN)["id"] == 42


def test_widget_tampered_or_old():
    data = signed({"id": 42, "first_name": "Ali", "auth_date": int(time.time())})
    with pytest.raises(ValueError):
        telegram.check_widget({**data, "id": 43}, TOKEN)
    old = signed({"id": 42, "auth_date": int(time.time()) - 3 * 24 * 3600})
    with pytest.raises(ValueError):
        telegram.check_widget(old, TOKEN)


def test_key_has_no_name_and_owner():
    k = r2.new_key("tg:42", "image/webp")
    assert k.startswith("u/tg:42/") and k.endswith(".webp")
    assert r2.owner(k) == "tg:42"
    assert r2.owner("u/x/../../y") is None
    assert r2.owner("boshqa/fayl.webp") is None


# ---------- emulyatordagi to'liq oqim ----------

emulator = pytest.mark.skipif(not (os.getenv("FIREBASE_AUTH_EMULATOR_HOST") and os.getenv("FIRESTORE_EMULATOR_HOST")),
                              reason="Firebase emulyatori yoqilmagan")


def id_token(custom: str) -> str:
    host = os.environ["FIREBASE_AUTH_EMULATOR_HOST"]
    req = urllib.request.Request(
        f"http://{host}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo",
        data=json.dumps({"token": custom, "returnSecureToken": True}).encode(),
        headers={"Content-Type": "application/json"},
    )
    return json.loads(urllib.request.urlopen(req).read())["idToken"]


@pytest.fixture(scope="module")
def client():
    from moto.server import ThreadedMotoServer
    import boto3
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    srv = ThreadedMotoServer(ip_address="127.0.0.1", port=0)
    srv.start()
    host, port = srv.get_host_and_port()
    os.environ.update(R2_ENDPOINT=f"http://{host}:{port}", R2_ACCESS_KEY_ID="test", R2_SECRET_ACCESS_KEY="test",
                      R2_BUCKET="smartcheck-test", R2_REGION="us-east-1")
    r2.client.cache_clear()
    boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], aws_access_key_id="test", aws_secret_access_key="test",
                 region_name="us-east-1").create_bucket(Bucket="smartcheck-test")
    from app.cloud.router import router

    app = FastAPI()
    app.include_router(router, prefix="/api")
    yield TestClient(app)
    srv.stop()


def login(client, name: str, role: str | None = None) -> dict:
    r = client.post("/api/cloud/auth/dev", json={"name": name})
    assert r.status_code == 200, r.text
    out = r.json()
    h = {"Authorization": f"Bearer {id_token(out['token'])}"}
    if role:
        assert client.post("/api/cloud/me/role", json={"role": role}, headers=h).status_code == 200
        out = client.post("/api/cloud/auth/dev", json={"name": name}).json()  # yangi token: rol bilan
        h = {"Authorization": f"Bearer {id_token(out['token'])}"}
    return h


@emulator
def test_full_flow(client):
    t = login(client, "Dilnoza Ustoz", "teacher")
    s = login(client, "Madina Oquvchi", "student")
    stranger = login(client, "Begona Oquvchi", "student")
    p = login(client, "Madina Onasi", "parent")

    # rolni keyin almashtirib bo'lmaydi
    assert client.post("/api/cloud/me/role", json={"role": "teacher"}, headers=s).status_code == 409
    # o'quvchi sinf yarata olmaydi
    assert client.post("/api/cloud/classes", json={"name": "8-B", "subject": "Matematika", "grade": 8}, headers=s).status_code == 403

    cls = client.post("/api/cloud/classes", json={"name": "8-B", "subject": "Matematika", "grade": 8}, headers=t).json()
    assert cls["join_code"].startswith("8B-")
    assert client.get("/api/cloud/classes/lookup", params={"code": cls["join_code"]}, headers=s).json()["class_name"] == "8-B"
    assert client.post("/api/cloud/classes/join", json={"code": "YOQ-KOD1"}, headers=s).status_code == 404
    j = client.post("/api/cloud/classes/join", json={"code": cls["join_code"].lower()}, headers=s)
    assert j.status_code == 200 and j.json()["class_id"] == cls["id"]

    from app.cloud import fb

    db = fb.db()
    c = db.collection("classes").document(cls["id"]).get().to_dict()
    assert c["student_ids"] == ["dev:madina-oquvchi"] and c["students"]["dev:madina-oquvchi"] == "Madina Oquvchi"
    assert db.collection("users").document("dev:madina-oquvchi").get().to_dict()["class_ids"] == [cls["id"]]
    notes = list(db.collection("users").document("dev:dilnoza-ustoz").collection("notifications").stream())
    assert len(notes) == 1

    # ota-ona bog'lanishi
    pc = db.collection("users").document("dev:madina-oquvchi").get().to_dict()["parent_code"]
    assert client.post("/api/cloud/parents/link", json={"code": pc}, headers=p).json()["student_id"] == "dev:madina-oquvchi"

    # rasm: imzolangan havola orqali yuklash
    body = b"RIFF....WEBPVP8 fake image bytes"
    pr = client.post("/api/cloud/uploads/presign", json={"content_type": "image/webp", "size": len(body)}, headers=s).json()
    assert pr["key"].startswith("u/dev:madina-oquvchi/")
    req = urllib.request.Request(pr["url"], data=body, method="PUT", headers=pr["headers"])
    assert urllib.request.urlopen(req).status == 200
    assert client.post("/api/cloud/uploads/presign", json={"content_type": "text/html", "size": 10}, headers=s).status_code == 415
    assert client.post("/api/cloud/uploads/presign", json={"content_type": "image/png", "size": 50_000_000}, headers=s).status_code == 413

    # topshiriq (mijoz yozadigan hujjat; bu yerda admin bilan)
    sub_id = "h1_dev:madina-oquvchi"
    db.collection("classes").document(cls["id"]).collection("submissions").document(sub_id).set(
        {"student_id": "dev:madina-oquvchi", "pages": [{"key": pr["key"]}, {"key": "u/dev:begona-oquvchi/2026-12/x.webp"}]}
    )
    view = {"class_id": cls["id"], "submission_id": sub_id}
    for who in (t, s, p):
        urls = client.post("/api/cloud/uploads/view", json=view, headers=who).json()["urls"]
        assert len(urls) == 1  # begona kalit tashlab yuboriladi
    assert urllib.request.urlopen(urls[0]).read() == body
    assert client.post("/api/cloud/uploads/view", json=view, headers=stranger).status_code == 403
    assert client.post("/api/cloud/uploads/view", json=view).status_code == 401


@emulator
def test_worker_checks_submission(client):
    """Worker: submitted → AI (soxta tekshiruvchi) → baho, natija va bildirishnoma."""
    from app.cloud import fb, worker

    db = fb.db()
    cid, hid, uid = "cw1", "hw1", "dev:worker-oquvchi"
    db.document(f"classes/{cid}").set({"name": "7-A", "teacher_id": "dev:t", "student_ids": [uid], "students": {uid: "W"}})
    db.document(f"classes/{cid}/homeworks/{hid}").set({"title": "Kasrlar", "teacher_id": "dev:t", "class_id": cid})
    db.document(f"classes/{cid}/homeworks/{hid}/private/key").set(
        {"problems": [{"problem_number": "1", "correct_answer": "$5/6$"}, {"problem_number": "2", "correct_answer": "3"}]})
    key = r2.new_key(uid, "image/webp")
    r2.client().put_object(Bucket=r2.bucket(), Key=key, Body=b"page-bytes")
    ref = db.document(f"classes/{cid}/submissions/{hid}_{uid}")
    ref.set({"homework_id": hid, "homework_title": "Kasrlar", "student_id": uid, "student_name": "W", "class_id": cid,
             "status": "submitted", "pages": [{"key": key}, {"key": "u/dev:begona/2026-12/x.webp"}]})

    seen = {}

    def fake(raw, k):
        seen["raw"], seen["key"] = raw, k
        return {"problems": [{"problem_number": "1", "status": "correct"}, {"problem_number": "2", "status": "correct"}]}

    assert worker.run_once(fake) == 1
    assert seen["raw"] == b"page-bytes"  # faqat o'quvchining o'z sahifasi o'qildi
    assert seen["key"][0] == {"problem_number": "1", "correct_answer": "5/6"}
    d = ref.get().to_dict()
    assert d["status"] == "checked" and d["score"] == 5 and d["checked_by"] == "ai" and d["correct_count"] == 2
    notes = [n.to_dict() for n in db.collection(f"users/{uid}/notifications").stream()]
    assert notes and notes[0]["href"] == f"/student/results/{cid}~{hid}_{uid}"
    assert worker.run_once(fake) == 0  # qayta tekshirilmaydi

    # rasm Firestore'da (pages/N): serversiz sayt shunday yuklaydi
    ref1 = db.document(f"classes/{cid}/submissions/hw3_{uid}")
    ref1.set({"homework_id": hid, "student_id": uid, "status": "submitted", "pages": [{"key": "fs:0"}]})
    ref1.collection("pages").document("0").set({"type": "image/webp", "data": b"fs-bytes"})
    assert worker.run_once(fake) == 1 and seen["raw"] == b"fs-bytes"

    # kompyuter tekshiruv o'rtasida o'chgan: ish navbatga qaytadi
    ref1.update({"status": "checking", "ai_tries": 1, "checking_at": datetime.now(timezone.utc)})
    assert worker.release_stuck(15) == 0
    assert worker.release_stuck(0) == 1
    assert ref1.get().to_dict()["status"] == "submitted" and ref1.get().to_dict()["ai_tries"] == 0
    assert worker.run_once(fake) == 1

    # AI xatosi: qaytadan "submitted", 3 urinishdan keyin o'qituvchiga qoladi
    ref2 = db.document(f"classes/{cid}/submissions/hw2_{uid}")
    ref2.set({"homework_id": "hw2", "student_id": uid, "status": "submitted", "pages": [{"key": key}]})

    def boom(raw, k):
        raise ConnectionError("ollama off")

    for _ in range(4):
        worker.run_once(boom)
    d2 = ref2.get().to_dict()
    assert d2["status"] == "needs_review" and d2["ai_tries"] == 3 and d2["ai_error"] == "ConnectionError"
    assert worker.pending() == []


@emulator
def test_email_profile(client):
    """Email bilan ochilgan hisob: profil bir marta yaratiladi, ism keyin so'rov bilan almashmaydi."""
    mail = f"sinov-{time.time_ns()}@example.com"
    host = os.environ["FIREBASE_AUTH_EMULATOR_HOST"]
    req = urllib.request.Request(
        f"http://{host}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo",
        data=json.dumps({"email": mail, "password": "sinov-parol-77", "returnSecureToken": True}).encode(),
        headers={"Content-Type": "application/json"},
    )
    h = {"Authorization": f"Bearer {json.loads(urllib.request.urlopen(req).read())['idToken']}"}
    assert client.post("/api/cloud/me/profile", json={"full_name": "Ali"}).status_code == 401
    assert client.post("/api/cloud/me/role", json={"role": "student"}, headers=h).status_code == 404  # profil hali yo'q
    first = client.post("/api/cloud/me/profile", json={"full_name": " Ali Valiyev "}, headers=h).json()
    assert first == {"role": None, "full_name": "Ali Valiyev"}
    assert client.post("/api/cloud/me/role", json={"role": "student"}, headers=h).status_code == 200
    again = client.post("/api/cloud/me/profile", json={"full_name": "Boshqa Ism"}, headers=h).json()
    assert again == {"role": "student", "full_name": "Ali Valiyev"}
