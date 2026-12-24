"""Lokal AI tekshiruvlari: AI soxtalashtiriladi (Ollama shart emas), kod qismi to'liq tekshiriladi."""

import json
import time

import cv2
import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import ai_check
from app.omr import written
from app.services import ai_checks as A
from app.services import local_ai

JPG = cv2.imencode(".jpg", np.full((60, 60, 3), 255, np.uint8))[1].tobytes()


def test_parse_test_items_fixes_letters_and_conflicts():
    r = A.parse_test_items(["1a", "2 q", "3.c", "4) d", "5", "5b", "5c", "12a", "x"], question_count=10)
    assert r["answers"] == {"1": "A", "2": "A", "3": "C", "4": "D", "5": None}
    assert r["uncertain"] == ["5"]


def test_grade_test_statuses():
    g = A.grade_test({"1": "A", "2": "B", "3": None}, {"1": "A", "2": "C", "3": "D", "4": "A"}, 4)
    assert [r["status"] for r in g["rows"]] == ["correct", "incorrect", "uncertain", "missing"]
    assert g["correct"] == 1 and g["score"] == 2


def test_answers_equal():
    assert A.answers_equal("x = 7", "7") is True
    assert A.answers_equal("0,5", "1/2") is True
    assert A.answers_equal("2; 3", "x=3, 2") is True
    assert A.answers_equal("5", "14") is False
    assert A.answers_equal("", "14") is None


def test_code_solve():
    assert A._code_solve("2x + 5 = 17") == "x = 6"
    assert A._code_solve("125 · 4 + 36") == "536"
    assert A._code_solve("x^2 - 5x + 6 = 0") == "x = 2; 3"
    assert A._code_solve("Poyezd 3 soatda necha km yuradi?") is None


def test_check_written_with_key(monkeypatch):
    monkeypatch.setattr(written, "transcribe", lambda raw, timeout=180: ["1", "2x=14", "x=7", "2", "x+3=16", "x=12"])
    r = A.check_written(JPG, [{"problem_number": "1", "correct_answer": "7"}, {"problem_number": "2", "correct_answer": "13"},
                              {"problem_number": "3", "correct_answer": "5"}])
    st = {p["problem_number"]: p["status"] for p in r["problems"]}
    assert st == {"1": "correct", "2": "incorrect", "3": "missing"}
    assert r["correct_count"] == 1 and r["score"] == 2


def test_diff_dictation():
    errs = A.diff_dictation("Bugun havo issiq, biz bordik.", "bugun xavo issiq biz bordik")
    assert [e["error_type"] for e in errs] == ["capitalization", "spelling", "punctuation", "punctuation"]


def _client():
    app = FastAPI()
    app.include_router(ai_check.router, prefix="/api")
    return TestClient(app)


def test_job_runs_with_fake_ai(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    monkeypatch.setattr(local_ai, "chat_json", lambda prompt, images=None, **kw: {"items": ["1a", "2b", "3c"]})
    # joy topish: model JSON'ni buzib yuborsa ham (bbox_2d= kalit, satr ichida raqamlar) o'qiladi
    monkeypatch.setattr(local_ai, "chat", lambda prompt, images=None, **kw:
                        '{"items":[{"label":"1","bbox_2d":[1,1,5,5]},{"label":"3","bbox_2d=": ["2,2,8,8"]}]}')
    with _client() as c:
        j = c.post("/api/ai/jobs", data={"kind": "test", "students": json.dumps([{"id": "s1", "name": "Ali", "files": 1}]),
                                         "answer_key": json.dumps({"1": "A", "2": "B", "3": "D"}), "question_count": "3"},
                   files=[("files", ("a.jpg", JPG, "image/jpeg"))]).json()
        for _ in range(50):
            s = c.get(f"/api/ai/jobs/{j['id']}").json()
            if s["stage"] == 3:
                break
            time.sleep(0.05)
        assert s["stage"] == 3 and s["results"][0]["correct"] == 2 and s["results"][0]["total"] == 3
        marks = {m["label"]: m["status"] for m in s["results"][0]["pages"][0]["marks"]}
        assert marks == {"1": "correct", "3": "incorrect"}
        img = c.get(f"/api/ai/jobs/{j['id']}/pages/s1/0")
        assert img.status_code == 200 and img.headers["content-type"] == "image/jpeg"


def test_job_validates_counts_and_key(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    c = _client()
    r = c.post("/api/ai/jobs", data={"kind": "test", "students": json.dumps([{"id": "s1", "files": 2}])},
               files=[("files", ("a.jpg", JPG, "image/jpeg"))])
    assert r.status_code == 422
    r = c.post("/api/ai/jobs", data={"kind": "test", "students": json.dumps([{"id": "s1", "files": 1}])},
               files=[("files", ("a.jpg", JPG, "image/jpeg"))])
    assert r.status_code == 422 and "kalit" in r.json()["detail"]


def test_endpoint_without_ollama(monkeypatch):
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    monkeypatch.setattr(local_ai, "OLLAMA_URL", "http://127.0.0.1:9")
    r = _client().post("/api/ai/written", files={"image": ("p.jpg", JPG, "image/jpeg")})
    assert r.status_code == 503 and "Lokal AI" in r.json()["detail"]


def test_delatex_then_code_solves():
    t = A.delatex(r"\frac{x}{2} + \frac{x}{4} = \frac{21}{2}")
    assert t == "x/2 + x/4 = 21/2" and A._code_solve(t) == "x = 14"
    assert A.delatex(r"3 \cdot 4 + \sqrt{16}") == "3 · 4 + sqrt(16)"


def test_parse_boxes_and_wanted_numbers():
    txt = '{"items":[{"label":"4","bbox_2d":[100,50,120,70]},{"label":"9","bbox_2d":[0,0,1,1]},{"label":"5)","bbox_2d=":["10,300,40,330"]},{"label":"6","bbox_2d":[{"bbox_2d": [0,0,20,40]}]}]}'
    b = A.parse_boxes(txt, ["4", "5", "6"], 200, 400)
    assert b["6"] == [0.0, 0.0, 0.1, 0.1]
    assert b["4"] == [0.5, 0.125, 0.6, 0.175] and b["5"] == [0.05, 0.75, 0.2, 0.825] and "9" not in b
    assert A.wanted_numbers("3, 5, 7-9 misollar") == {"3", "5", "7", "8", "9"}
    assert A.wanted_numbers("hammasi") is None


def test_refine_marks_line_end_ignores_grid():
    """Belgi katak chiziqlariga emas, qator oxiridagi siyohga qo'yiladi."""
    import cv2
    import numpy as np

    img = np.full((600, 800, 3), 250, np.uint8)
    for k in range(0, 800, 25):  # och ko'k katak
        cv2.line(img, (k, 0), (k, 599), (235, 200, 170), 1)
        cv2.line(img, (0, k), (799, k), (235, 200, 170), 1)
    cv2.line(img, (90, 0), (90, 599), (60, 60, 230), 2)  # qizil hoshiya
    cv2.putText(img, "4", (100, 140), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (120, 40, 20), 3)
    cv2.putText(img, "4*3=12   5*2=10", (170, 140), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (120, 40, 20), 3)
    ok, buf = cv2.imencode(".jpg", img)
    res = A.refine_marks(buf.tobytes(), {"4": [100 / 800, 105 / 600, 130 / 800, 145 / 600]})["4"]
    x2 = 170 + cv2.getTextSize("4*3=12   5*2=10", cv2.FONT_HERSHEY_SIMPLEX, 1.2, 3)[0][0]
    assert res["at"] is not None
    assert abs(res["at"][0] * 800 - x2) < 15
    assert abs(res["at"][1] * 600 - 125) < 20
    assert res["box"][0] * 800 >= 95 and res["box"][2] * 800 <= 140


def test_answers_equal_units_and_roots():
    for a, b in [("65.5°", "65.5"), ("5 km", "5"), ("48 000 soʻm", "48000"), ("40%", "40"), ("x = ±8", "8; -8"), ("x1 = 3, x2 = 6", "3; 6"),
                 ("x_1 = 6; x_2 = 3", "3; 6"), ("60 bet", "60")]:
        assert A.answers_equal(a, b) is True, (a, b)
    for a, b in [("65°", "66"), ("5 km", "6 km"), ("x1 = 3, x2 = 5", "3; 6"), ("±8", "8"), ("4x", "4")]:
        assert A.answers_equal(a, b) is not True, (a, b)


def test_job_own_key_per_student(monkeypatch):
    """Ikki variantli test: bir xil javob, lekin har kim o'z varianti kaliti bilan baholanadi."""
    monkeypatch.delenv("LAB_PASSWORD", raising=False)
    monkeypatch.setattr(A, "read_test_answers", lambda raw, n, o: {"answers": {"1": "A", "2": "B"}, "uncertain": [], "raw": []})
    sts = [{"id": "s1", "name": "Ali", "files": 1}, {"id": "s2", "name": "Vali", "files": 1, "key": {"1": "C", "2": "B"}}]
    with _client() as c:
        j = c.post("/api/ai/jobs", data={"kind": "test", "students": json.dumps(sts), "answer_key": json.dumps({"1": "A", "2": "B"}), "annotate": "false"},
                   files=[("files", ("a.jpg", JPG, "image/jpeg"))] * 2).json()
        for _ in range(50):
            s = c.get(f"/api/ai/jobs/{j['id']}").json()
            if s["stage"] == 3:
                break
            time.sleep(0.05)
        assert [r["correct"] for r in s["results"]] == [2, 1]
