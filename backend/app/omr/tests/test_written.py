"""Nazorat ishi: AI'siz qismlar — kod tekshiruvi va AI ulanmaganda javob."""

from __future__ import annotations

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.omr import router as R
from app.omr import written as W

pytest.importorskip("sympy")


def verdicts(lines):
    return [(r["kind"], r["ok"]) for r in W.check_lines(lines)]


def test_arith():
    assert W.check_arith("75602·3+14856·4=72756") == {"ok": False, "expected": "286230"}
    assert W.check_arith("21006 * 7 = 147042")["ok"] is True
    assert W.check_arith("2007·9−3016·2=12031")["ok"] is True
    assert W.check_arith("2 kunda 12000 dona") is None  # matn


def test_lengths():
    assert W.check_arith("Ikkinchisi=2·4cm·6mm=9cm 2mm")["ok"] is True
    r = W.check_arith("Uchinchisi=9cm 2mm-4cm=5cm 3mm")
    assert r == {"ok": False, "expected": "5 sm 2 mm"}


def test_equation_chain_finds_wrong_answer():
    rows = W.check_lines(["x/2 + x/4 = 21/2", "3x/4 = 21/2", "x = 5"])
    assert [(r["kind"], r["ok"]) for r in rows] == [("equation", None), ("equation", True), ("answer", False)]
    assert rows[2]["note"] == "to'g'risi x = 14"


def test_equation_wrong_step():
    rows = W.check_lines(["2x + 4 = 10", "2x = 14", "x = 7"])
    assert rows[1]["ok"] is False and "qadamda" in rows[1]["note"]
    assert rows[2]["ok"] is False  # javob boshlang'ich tenglamaga nisbatan baholanadi (to'g'risi 3)


def test_several_problems_and_numbers():
    assert verdicts(["1) 2x=14", "x=7", "x+3=16", "x=13", "x²-4x+4=0", "(x-2)²=0", "x=2", "4", "5·2=10"]) == [
        ("equation", None), ("answer", True), ("equation", None), ("answer", True),
        ("equation", None), ("equation", True), ("answer", True), ("text", None), ("arith", True)]


def test_endpoint_without_ollama(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    monkeypatch.setattr(W.local_ai, "OLLAMA_URL", "http://127.0.0.1:9")  # hech kim tinglamaydi
    app = FastAPI()
    app.include_router(R.router, prefix="/api")
    ok, buf = cv2.imencode(".jpg", np.full((50, 50, 3), 255, np.uint8))
    r = TestClient(app).post("/api/lab/omr/written", files={"image": ("p.jpg", buf.tobytes(), "image/jpeg")})
    assert r.status_code == 503 and "Lokal AI" in r.json()["detail"]


def test_group_and_judge_without_ai():
    lines = ["1", "5+x-8=3", "x=6", "4", "4·3=12", "5·2=11", "5", "2 kunda 12000 dona", "4 kunda 24000 dona"]
    rows = W.check_lines(lines)
    groups = W.group_problems(rows)
    assert [g["number"] for g in groups] == ["1", "4", "5"]
    calls = []

    def fake_ai(prompt):
        calls.append(prompt)
        return {"problems": [{"number": "5", "verdict": "wrong", "reason": "4 kunda 24000 emas, 48000"}]}

    res = W.judge_problems(rows, groups, fake_ai)
    assert [(p["number"], p["verdict"], p["by"]) for p in res] == [("1", "correct", "code"), ("4", "wrong", "code"), ("5", "wrong", "ai")]
    assert len(calls) == 1 and "Problem 5" in calls[0] and "Problem 4" not in calls[0]  # kod hal qilganini AI'ga yubormaymiz


def test_unnumbered_equations_split_and_unsure_ai():
    rows = W.check_lines(["2x=14", "x=7", "x+3=16", "x=13", "Masala: olma", "javob 5"])
    groups = W.group_problems(rows)
    assert [g["number"] for g in groups] == ["1", "2", "3"]
    res = W.judge_problems(rows, groups, lambda p: {"problems": [{"number": "3", "verdict": "wrong", "reason": "Shart to'liq o'qilmadi"}]})
    assert res[2]["verdict"] == "unclear"  # AI "xato" desa-yu, sababi noaniq bo'lsa — o'qituvchi ko'rsin
    res = W.judge_problems(rows, groups, lambda p: {})
    assert res[2]["verdict"] == "unclear" and res[0]["verdict"] == "correct"


def test_inline_labels_split_problems():
    rows = W.check_lines(["1) 1/2+1/3=3/6+2/6=5/6", "2) 2/5+1/5=3/5", "3. 2.5+1=3.5", "(4) 7+1=9"])
    assert [r.get("label") for r in rows] == ["1", "2", "3", "4"]
    assert [r["ok"] for r in rows] == [True, True, True, False]
    groups = W.group_problems(rows)
    assert [(g["number"], g["rows"]) for g in groups] == [("1", [0]), ("2", [1]), ("3", [2]), ("4", [3])]
    # o'nli son raqam deb olinmaydi
    assert W.check_lines(["2.5+1=3.5"])[0].get("label") is None
