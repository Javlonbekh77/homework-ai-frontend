"""/api/omr/report: Telegram'ga so'rov yuborilmaydi — _call soxtalashtiriladi."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import omr_report as R


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    R._known.clear()
    R._sent.clear()
    app = FastAPI()
    app.include_router(R.router, prefix="/api")
    return TestClient(app)


@pytest.fixture()
def tg(monkeypatch):
    calls: list[tuple[str, dict]] = []
    replies: dict[str, object] = {"getMe": {"username": "sc_test_bot"}, "sendMessage": {"message_id": 7}, "getUpdates": []}

    def fake(method, params=None, timeout=15):
        calls.append((method, params or {}))
        return replies[method]

    monkeypatch.setenv("OMR_BOT_TOKEN", "123:abc")
    monkeypatch.setattr(R, "_call", fake)
    return calls, replies


def test_status_without_token(client, monkeypatch):
    monkeypatch.delenv("OMR_BOT_TOKEN", raising=False)
    assert client.get("/api/omr/report/status").json() == {"configured": False, "bot": None}


def test_send_without_token_is_503(client, monkeypatch):
    monkeypatch.delenv("OMR_BOT_TOKEN", raising=False)
    r = client.post("/api/omr/report/send", json={"chat_id": -1, "title": "T", "total_q": 10, "checked": 0})
    assert r.status_code == 503


def test_status_with_token(client, tg):
    assert client.get("/api/omr/report/status").json() == {"configured": True, "bot": "sc_test_bot"}


def test_status_bad_token(client, monkeypatch):
    monkeypatch.setenv("OMR_BOT_TOKEN", "bad")

    def fail(method, params=None, timeout=15):
        raise R.HTTPException(400, "Telegram: Unauthorized")

    monkeypatch.setattr(R, "_call", fail)
    assert client.get("/api/omr/report/status").json() == {"configured": True, "bot": None, "error": "Telegram: Unauthorized"}


def test_groups_from_updates(client, tg):
    calls, replies = tg
    replies["getUpdates"] = [
        {"update_id": 5, "my_chat_member": {"chat": {"id": -100, "type": "supergroup", "title": "7-A ota-onalar"}, "new_chat_member": {"status": "member"}}},
        {"update_id": 6, "message": {"chat": {"id": 42, "type": "private"}}},
        {"update_id": 7, "my_chat_member": {"chat": {"id": -200, "type": "group", "title": "Eski"}, "new_chat_member": {"status": "left"}}},
    ]
    g = client.get("/api/omr/report/groups").json()["groups"]
    assert g == [{"id": -100, "title": "7-A ota-onalar"}]
    # o'qilganlar tasdiqlanadi, guruh keyingi so'rovda ham eslab qolinadi
    assert calls[-1] == ("getUpdates", {"offset": 8, "limit": 1})
    replies["getUpdates"] = []
    assert client.get("/api/omr/report/groups").json()["groups"] == g


def test_send_summary(client, tg):
    calls, _ = tg
    body = {"chat_id": -100, "title": "Algebra <1>", "total_q": 20, "checked": 3, "class_size": 25,
            "scores": [20, 15, 8], "hard": [[3, 2], [7, 1]]}
    r = client.post("/api/omr/report/send", json=body)
    assert r.status_code == 200 and r.json()["ok"]
    method, params = calls[-1]
    text = params["text"]
    assert method == "sendMessage" and params["chat_id"] == -100 and params["parse_mode"] == "HTML"
    assert "Algebra &lt;1&gt;" in text  # HTML qochiriladi
    assert "3</b> / 25" in text and "14.3 / 20" in text
    assert "3-savol (2 ta)" in text
    assert "1. " not in text  # ro'yxat so'ralmagan: o'quvchilar ko'rinmaydi


def test_send_with_rows_sorted(client, tg):
    calls, _ = tg
    body = {"chat_id": -100, "title": "T", "total_q": 10, "checked": 2, "scores": [4, 9],
            "rows": [{"label": "№3", "correct": 4, "total": 10}, {"label": "Ali", "correct": 9, "total": 10}]}
    client.post("/api/omr/report/send", json=body)
    text = calls[-1][1]["text"]
    assert text.index("🥇 Ali — 9/10") < text.index("🥈 №3 — 4/10")


def test_homework_wording_and_grades(client, tg):
    calls, _ = tg
    body = {"chat_id": -1, "title": "Kasrlar", "kind": "control", "total_q": 5, "checked": 2, "scores": [5, 2],
            "grades": [5, 2], "hard": [[3, 1]], "rows": [{"label": "A", "correct": 5, "total": 5}, {"label": "B", "correct": 2, "total": 5}]}
    client.post("/api/omr/report/send", json=body)
    text = calls[-1][1]["text"]
    assert "3-misol (1 ta)" in text and "<b>5</b> — 1 ta" in text and "Reyting" in text


def test_send_without_key(client, tg):
    calls, _ = tg
    client.post("/api/omr/report/send", json={"chat_id": -1, "title": "T", "total_q": 10, "checked": 4})
    assert "Kalit kiritilmagan" in calls[-1][1]["text"]


def test_send_rate_limit(client, tg):
    body = {"chat_id": -1, "title": "T", "total_q": 10, "checked": 0}
    codes = [client.post("/api/omr/report/send", json=body).status_code for _ in range(R.SEND_PER_MIN + 1)]
    assert codes[-1] == 429 and set(codes[:-1]) == {200}


def test_validation(client, tg):
    r = client.post("/api/omr/report/send", json={"chat_id": -1, "title": "x" * 200, "total_q": 10, "checked": 0})
    assert r.status_code == 422
