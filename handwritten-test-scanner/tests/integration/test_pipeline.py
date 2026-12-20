"""To'liq jarayon: sintetik sahifalar (EMNIST test belgilari) va haqiqiy surat (fixtures/real)."""

import csv
from pathlib import Path

import pytest

from app.services.evaluation import TruthPair, score_page
from app.services.recognition_service import recognize
from app.utils.image_io import read_image
from app.utils.synthetic import make_page
from tests.conftest import needs_models

REAL = Path(__file__).resolve().parents[1] / "fixtures" / "real"
pytestmark = needs_models


def run(n, layout, mode="classical_ml", seed=11, **kw):
    pg = make_page(n, layout, seed=seed, **kw)
    r = recognize(pg.image, mode, expected=n)
    truth = [TruthPair(t.question, t.answer, t.number_center, t.letter_center) for t in pg.truth]
    return r, score_page(r, truth), pg


@pytest.mark.parametrize("layout,n,kw", [
    ("A", 10, {}), ("B", 10, {}), ("C", 11, {}), ("D", 10, {}), ("R", 12, {}),
    ("A", 10, {"ink": "black"}), ("B", 10, {"ink": "purple", "paper": "lined"}), ("C", 10, {"paper": "plain"}),
    ("A", 10, {"upper": 1.0}), ("B", 12, {"rotate": 5, "perspective": 0.03}), ("A", 8, {"separators": True}),
])
def test_layouts(layout, n, kw):
    r, s, _ = run(n, layout, **kw)
    assert s.detected >= n - 1
    assert s.exact >= n - 2, s.errors
    # avtomatik qabul qilinganlarda xato bo'lmasin (kichik sahifada 0 ta)
    assert s.accepted_exact >= s.accepted - 1, s.errors


def test_one_question():
    r, s, _ = run(1, "A")
    assert s.exact == 1


@pytest.mark.parametrize("n", [50, 100])
def test_large_exams(n):
    r, s, pg = run(n, "E", seed=21)
    assert s.detected >= 0.9 * n
    assert s.exact >= 0.8 * n, s.errors[:10]
    assert any(a["question"] == 100 for a in r["answers"]) or n < 100 or "100" in " ".join(s.errors)


def test_missing_detected():
    r, s, _ = run(10, "A", missing=[4, 7])
    assert {4, 7} <= set(r["missing_questions"])


def test_duplicate_detected():
    r, s, _ = run(10, "B", duplicate=[3])
    assert 3 in {d["question"] for d in r["duplicates"]}


def test_strict_mode_works():
    """strict_algorithm classical_ml'dan kuchsizroq (benchmark'ga qarang), lekin xatolarini qabul qilmasligi kerak."""
    for seed in (11, 12, 13):
        r, s, _ = run(10, "A", mode="strict_algorithm", seed=seed)
        assert s.detected >= 9
        assert s.accepted_exact == s.accepted, s.errors


def test_answer_key_not_used_in_recognition():
    import inspect

    from app.services import recognition_service
    src = inspect.getsource(recognition_service)
    assert "answer_key" not in src and "grading" not in src


def _real_labels():
    if not (REAL / "labels.csv").exists():
        return {}
    out: dict[str, list[tuple[int, str]]] = {}
    for row in csv.DictReader(open(REAL / "labels.csv")):
        out.setdefault(row["image"], []).append((int(row["question"]), row["answer"].upper()))
    return out


@pytest.mark.parametrize("image", sorted(_real_labels()) or [pytest.param("none", marks=pytest.mark.skip("haqiqiy suratlar yo'q"))])
def test_real_photos(image):
    """Haqiqiy daftar suratlari: kamida 80% aniq juft va avtomatik qabul qilinganlarda xato yo'q."""
    truth = _real_labels()[image]
    r = recognize(read_image(str(REAL / image)), "classical_ml", expected=max(q for q, _ in truth))
    got = {(a["question"], a["answer"]) for a in r["answers"]}
    exact = sum(t in got for t in truth)
    assert exact >= 0.8 * len(truth)
    wrong_accepted = [(a["question"], a["answer"]) for a in r["answers"] if a["status"] == "accepted" and (a["question"], a["answer"]) not in set(truth)]
    assert wrong_accepted == []
