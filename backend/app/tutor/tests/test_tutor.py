"""Repetitor doskasi: SymPy yechuvchi, joylash, validator va API (Ollama'siz)."""

from __future__ import annotations

import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.tutor import ai, layout, solver
from app.tutor import router as R
from app.tutor.scenario import Scenario, validate


@pytest.mark.parametrize(
    "q, answer",
    [
        ("3x + 5 = 20 tenglamani yech", "x = 5"),
        ("2(x − 3) = 10", "x = 8"),
        ("5x+3=2x+12", "x = 3"),
        ("x/2 = 4", "x = 8"),
        ("1/2 + 1/3 ni qo'sh", "5/6"),
        ("Hisobla: 3/4 - 1/6", "7/12"),
    ],
)
def test_solver_and_layout(q, answer):
    les = solver.solve(q)
    assert les is not None and les.answer == answer
    sc = layout.build(les)
    assert validate(sc) == []
    last = sc.steps[-1].actions
    assert any(a.do == "box" for a in last)


def test_quadratic():
    les = solver.solve("x^2 - 5x + 6 = 0")
    assert les and "x_1 = 2" in les.answer and "x_2 = 3" in les.answer
    assert validate(layout.build(les)) == []


def test_word_problem_goes_to_model():
    assert solver.solve("Kitob 40 000 so'm, 25% chegirma bor. Necha so'm bo'ladi?") is None


def test_check_equalities():
    assert solver.check_equalities(r"40\,000 : 4 = 10\,000")
    assert solver.check_equalities(r"\frac{8 \cdot 5}{2} = 20")
    assert not solver.check_equalities(r"\frac{8 \cdot 5}{2} = 21")
    assert solver.check_equalities(r"S = \frac{a \cdot h}{2}")  # harfli — tekshirilmaydi


def test_layout_overflow_clears_board():
    les = solver.Lesson("Uzun", "test", "1", [solver.Beat(f"{i}-qadam: hisoblaymiz va yozamiz.", math=f"{i} + {i} = {2 * i}") for i in range(1, 9)])
    sc = layout.build(les)
    assert validate(sc) == []
    assert any(a.do == "clear" for st in sc.steps for a in st.actions)
    for st in sc.steps:
        for a in st.actions:
            at = getattr(a, "at", None)
            if at:
                assert 0 <= at[0] <= 24 and 0 <= at[1] <= 16


def test_validator_catches_errors():
    sc = Scenario.model_validate({
        "title": "t", "topic": "t",
        "steps": [{"id": "s1", "say": "Привет мир", "actions": [{"do": "box", "target": "nope", "onWord": 5}]}],
    })
    errs = validate(sc)
    assert any("lotin" in e for e in errs)
    assert any("nope" in e for e in errs)
    assert any("onWord" in e for e in errs)


GOOD_PLAN = {
    "title": "Chegirmani topamiz", "topic": "foizlar", "answer": "30000 so'm",
    "steps": [
        {"say": "Kitob qirq ming so'm, chegirma yigirma besh foiz.", "math": r"40000 \cdot 25\%", "note": ""},
        {"say": "Yigirma besh foiz — bu narxning to'rtdan biri.", "math": "40000 : 4 = 10000", "note": "25% = 1/4"},
        {"say": "Narxdan chegirmani ayiramiz va javobni topamiz.", "math": "40000 - 10000 = 30000", "note": ""},
    ],
}


def test_plan_errors_and_lesson():
    assert ai.plan_errors(GOOD_PLAN) == []
    bad = {**GOOD_PLAN, "steps": [*GOOD_PLAN["steps"][:2], {"say": "Javob shunday chiqadi, demak.", "math": "40000 - 10000 = 31000", "note": ""}]}
    assert any("hisobda xato" in e for e in ai.plan_errors(bad))
    sc = layout.build(ai.to_lesson(GOOD_PLAN))
    assert validate(sc) == []


def test_write_plan_retries(monkeypatch):
    calls = []

    def fake(prompt, images=None, **kw):
        calls.append(prompt)
        return {"steps": []} if len(calls) == 1 else GOOD_PLAN

    monkeypatch.setattr(ai.local_ai, "chat_json", fake)
    les = ai.write_plan("Kitob 40000 so'm, 25% chegirma")
    assert len(calls) == 2 and "xatolar" in calls[1]
    assert les.answer == "30000 so'm"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    monkeypatch.setattr(ai.local_ai, "chat_json", lambda *a, **k: GOOD_PLAN)
    R._jobs.clear()
    R._queue = None
    R._worker = None
    app = FastAPI()
    app.include_router(R.router, prefix="/api")
    with TestClient(app) as c:
        yield c


def _wait(c, jid):
    for _ in range(100):
        d = c.get(f"/api/ai/tutor/lessons/{jid}").json()
        if d["status"] in ("ready", "failed"):
            return d
        time.sleep(0.05)
    raise AssertionError(d)


def test_api_equation(client):
    jid = client.post("/api/ai/tutor/lessons", data={"text": "3x + 5 = 20"}).json()["id"]
    d = _wait(client, jid)
    assert d["status"] == "ready" and d["scenario"]["answer"] == "x = 5"
    assert d["scenario"]["steps"][0]["actions"][0]["do"] == "write_text"


def test_api_word_problem_uses_model(client):
    jid = client.post("/api/ai/tutor/lessons", data={"text": "Kitob 40 000 so'm, 25% chegirma. Narxi?"}).json()["id"]
    d = _wait(client, jid)
    assert d["status"] == "ready" and d["scenario"]["title"] == "Chegirmani topamiz"


def test_api_requires_input(client):
    assert client.post("/api/ai/tutor/lessons", data={"text": "  "}).status_code == 400
    assert client.get("/api/ai/tutor/lessons/nope").status_code == 404


def test_tex_repairs():
    # JSON'da "\t" (tab) va "\f" (form feed) bo'lib qolgan TeX, KaTeX'da izoh bo'ladigan %
    assert ai.fix_tex("40000 \times 15\\text{%} = 6000") == r"40000 \times 15\% = 6000"
    assert ai.fix_tex("\x0crac{1}{2}") == r"\frac{1}{2}"
    assert ai.answer_tex("68 000 so'm") == r"68\,000\ \text{so'm}"
    assert ai.answer_tex("x = 5") == "x = 5"
    assert "imes" not in ai._clean_say("P = 2 \times 13")


def test_tidy_drops_repeats_and_writes_answer():
    data = {"title": "t", "topic": "t", "answer": "26 sm", "steps": [
        {"say": "Perimetrni topamiz, buning uchun formula kerak.", "math": "P = 2(a + b)", "note": ""},
        {"say": "Hisoblaymiz: ikki karra o'n uch.", "math": r"2 \cdot 13 = 26", "note": ""},
        {"say": "Javob: perimetr 26 sm.", "math": "", "note": ""},
        {"say": "Perimetr 26 sm.", "math": "", "note": ""},
    ]}
    t = ai.tidy(data)
    assert len(t["steps"]) == 3 and t["steps"][-1]["math"] == r"26\ \text{sm}"
    assert ai.plan_errors(t) == []
