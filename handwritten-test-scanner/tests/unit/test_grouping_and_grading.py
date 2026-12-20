from app.core.digit_grouping import parse_number
from app.services.grading_service import CorrectionError, effective_answers, grade, validate_correction

import pytest


def test_parse_number():
    assert parse_number("1") == (1, None)
    assert parse_number("100") == (100, None)
    assert parse_number("0") == (None, "zero")
    assert parse_number("05") == (None, "leading_zero")
    assert parse_number("101") == (None, "too_large")
    assert parse_number("1000") == (None, "too_many_digits")


def _res():
    a = lambda pid, q, ans, st: {"pair_id": pid, "question": q, "question_text": str(q), "answer": ans, "status": st}  # noqa: E731
    return {"expected_questions": 4, "answers": [a(0, 1, "A", "accepted"), a(1, 2, "B", "needs_review"), a(2, 3, "C", "accepted"), a(3, 3, "D", "duplicate")]}


def test_grade_not_final_while_unresolved():
    r = grade(_res(), [], {1: "A", 2: "B", 3: "C", 4: "D"})
    assert r["final"] is False
    assert r["correct"] == 1 and r["unresolved"] == 2 and r["unanswered"] == 1


def test_grade_after_corrections():
    corr = [{"action": "confirm", "pair_id": 1}, {"action": "reject", "pair_id": 3}, {"action": "add", "question": 4, "answer": "A"}]
    r = grade(_res(), corr, {1: "A", 2: "B", 3: "C", 4: "D"})
    assert r["final"] is True
    assert (r["correct"], r["incorrect"], r["unanswered"]) == (3, 1, 0)
    assert r["percentage"] == 75.0


def test_corrections_do_not_modify_raw():
    raw = _res()
    effective_answers(raw, [{"action": "set", "pair_id": 0, "question": 2, "answer": "D"}])
    assert raw["answers"][0]["question"] == 1


def test_validate_correction():
    with pytest.raises(CorrectionError):
        validate_correction({"action": "set", "pair_id": 0, "question": 101, "answer": "A"}, {0})
    with pytest.raises(CorrectionError):
        validate_correction({"action": "set", "pair_id": 0, "question": 1, "answer": "E"}, {0})
    with pytest.raises(CorrectionError):
        validate_correction({"action": "confirm", "pair_id": 9}, {0})
