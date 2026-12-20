"""Joylashuv va juftlash: OCR'siz, sun'iy to'rtburchaklar bilan (tanish natijasi oldindan berilgan)."""

import random

import pytest

from app.core.glyph import Glyph, onehot
from app.core.semantic_validation import validate
from app.core.spatial_association import associate

H = 40


class Page:
    def __init__(self):
        self.glyphs: list[Glyph] = []

    def add(self, ch, x, y, w=24, h=H, **kw):
        g = Glyph(len(self.glyphs), x, y, x + w, y + h, onehot(ch), **kw)
        self.glyphs.append(g)
        return x + w

    def pair(self, q: int, letter: str, x: float, y: float, gap: float = 10, digit_gap: float = 4, sep: str | None = None):
        for d in str(q):
            x = self.add(d, x, y) + digit_gap
        if sep:
            x = self.add("1", x, y + H - 8, w=6, h=6, separator=True) + 4
        lh = int(H * 0.65) if letter in "ac" else H
        self.add(letter, x + gap, y + (H - lh), h=lh)

    def run(self, expected=None):
        pairs, unmatched = associate(self.glyphs, H)
        v = validate(pairs, unmatched, self.glyphs, H, expected)
        return v


def read(v):
    return sorted((p.question, p.answer) for p in v.answers if p.question is not None)


def test_single_column():
    p = Page()
    truth = [(q, "ABCD"[q % 4]) for q in range(1, 11)]
    for i, (q, a) in enumerate(truth):
        p.pair(q, a.lower(), 50, 30 + i * 70)
    assert read(p.run(10)) == truth


def test_multiple_columns_close_together():
    """Ustunlar yaqin: ochko'z yaqin-qo'shni xato juftlashi mumkin bo'lgan holat."""
    p = Page()
    truth = []
    for c, start in enumerate((1, 5, 9)):
        for r in range(4 if c < 2 else 2):
            q = start + r
            a = "ABCD"[(q * 3) % 4]
            truth.append((q, a))
            p.pair(q, a.lower(), 40 + c * 150, 30 + r * 70)
    assert read(p.run(10)) == sorted(truth)


def test_unequal_columns_and_rows_same_line():
    p = Page()
    lay = {1: (0, 0), 2: (0, 1), 3: (0, 2), 4: (0, 3), 5: (0, 4), 6: (0, 5), 7: (1, 0), 8: (1, 1), 9: (1, 2), 10: (2, 0), 11: (2, 1)}
    truth = []
    for q, (c, r) in lay.items():
        a = "ABCD"[q % 4]
        truth.append((q, a))
        p.pair(q, a.lower(), 40 + c * 170, 30 + r * 70)
    assert read(p.run(11)) == sorted(truth)


def test_row_based_layout_irregular_spacing():
    p = Page()
    rows = [[1, 2, 3, 4], [5, 6], [7, 8, 9, 10]]
    truth = []
    rnd = random.Random(1)
    for r, qs in enumerate(rows):
        x = 30
        for q in qs:
            a = "ABCD"[q % 4]
            truth.append((q, a))
            p.pair(q, a.lower(), x, 30 + r * 80 + rnd.randint(-6, 6), gap=rnd.randint(4, 30))
            x += 150 + rnd.randint(0, 60)
    assert read(p.run(10)) == sorted(truth)


def test_hundred_questions_and_three_digits():
    p = Page()
    truth = []
    for q in range(1, 101):
        c, r = (q - 1) // 25, (q - 1) % 25
        a = "ABCD"[(q * 7) % 4]
        truth.append((q, a))
        p.pair(q, a.lower(), 30 + c * 200, 30 + r * 64)
    v = p.run(100)
    assert read(v) == truth
    assert (100, truth[-1][1]) in read(v)
    assert v.missing == []


def test_random_order_output_sorted():
    p = Page()
    qs = list(range(1, 13))
    random.Random(3).shuffle(qs)
    for i, q in enumerate(qs):
        p.pair(q, "b", 40 + (i % 3) * 170, 30 + (i // 3) * 70)
    v = p.run(12)
    assert [a.question for a in v.answers] == list(range(1, 13))


def test_missing_and_duplicate():
    p = Page()
    for i, q in enumerate([1, 2, 3, 5, 6, 6]):
        p.pair(q, "a" if i != 5 else "c", 40, 30 + i * 70)
    v = p.run(6)
    assert v.missing == [4]
    assert 6 in v.duplicates and len(v.duplicates[6]) == 2
    assert all(a.status == "duplicate" for a in v.answers if a.question == 6)


def test_orphan_letter_and_number_not_forced():
    p = Page()
    p.pair(1, "a", 40, 30)
    p.add("b", 40, 200)  # yolg'iz harf
    p.add("7", 300, 400)  # yolg'iz son
    v = p.run(1)
    assert read(v) == [(1, "A")]
    kinds = sorted(u.kind for u in v.unmatched)
    assert kinds == ["number_without_letter", "orphan_letter"]


def test_separator_between_number_and_letter():
    p = Page()
    p.pair(10, "b", 40, 30, sep=".")
    p.pair(11, "c", 40, 110, sep=".")
    assert read(p.run(11))[-2:] == [(10, "B"), (11, "C")]


def test_out_of_range_not_silently_fixed():
    p = Page()
    p.pair(101, "a", 40, 30)
    p.pair(0, "b", 40, 110)
    v = p.run(10)
    st = {a.question_text: a.status for a in v.answers}
    assert st == {"101": "out_of_range", "0": "out_of_range"}
    assert all(a.question is None for a in v.answers)


def test_extra_answer_above_expected():
    p = Page()
    p.pair(1, "a", 40, 30)
    p.pair(12, "b", 40, 110)
    v = p.run(10)
    assert {a.question: a.status for a in v.answers}[12] == "out_of_range"


@pytest.mark.parametrize("dy", [-10, 0, 10])
def test_moderate_vertical_misalignment(dy):
    p = Page()
    p.add("3", 40, 30)
    p.add("d", 80, 30 + dy)
    assert read(p.run(3)) == [(3, "D")]
