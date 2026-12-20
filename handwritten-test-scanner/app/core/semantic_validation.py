"""Grammatika va tekshiruv: SON [ajratuvchi] HARF, son 1..100, harf A-D.

Hech narsa o'ylab topilmaydi: yetishmagan savolga javob qo'yilmaydi, ziddiyatli javoblar avtomatik
tanlanmaydi, kalit (to'g'ri javoblar) bu yerda umuman ishlatilmaydi.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field

from app.config import SETTINGS, ReviewConfig
from app.core import confidence
from app.core.digit_grouping import number_alternatives
from app.core.glyph import Glyph
from app.core.layout_detection import Layout, detect, sequence_anomalies
from app.core.spatial_association import Association

STATUSES = ("accepted", "needs_review", "unreadable", "duplicate", "missing", "out_of_range")


@dataclass
class AnswerPair:
    pair_id: int
    question: int | None
    question_text: str
    answer: str
    number_score: float
    letter_score: float
    association_score: float
    segmentation_score: float
    overall_score: float
    status: str
    box: tuple[float, float, float, float]  # ishchi rasm koordinatalari [x0,y0,x1,y1]
    number_box: tuple[float, float, float, float]
    letter_box: tuple[float, float, float, float]
    glyph_ids: list[int]
    number_glyph_ids: list[int] = field(default_factory=list)
    letter_glyph_id: int = -1
    alternatives: list[str] = field(default_factory=list)  # harf variantlari
    number_alternatives: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Unmatched:
    glyph_id: int
    kind: str  # "orphan_letter" | "number_without_letter" | "unknown"
    box: tuple[float, float, float, float]
    candidates: list[tuple[str, float]]


@dataclass
class Validation:
    answers: list[AnswerPair]
    missing: list[int]
    duplicates: dict[int, list[int]]  # savol -> pair_id'lar
    unmatched: list[Unmatched]
    layout: Layout


def _union(boxes: list[tuple[float, float, float, float]]) -> tuple[float, float, float, float]:
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def validate(assocs: list[Association], unmatched_ids: list[int], glyphs: list[Glyph], H: float,
             expected: int | None, cfg: ReviewConfig = SETTINGS.review) -> Validation:
    by_id = {g.id: g for g in glyphs}
    answers: list[AnswerPair] = []
    for k, a in enumerate(assocs):
        ns = confidence.number_score(a, by_id)
        ls = confidence.letter_score(a, by_id)
        as_ = confidence.association_score(a)
        ss = confidence.segmentation_score(a, by_id, H)
        L = by_id[a.letter_id]
        letter, _ = L.best_letter()
        nb = _union([by_id[i].box for i in a.group.glyph_ids])
        pair = AnswerPair(
            pair_id=k, question=a.group.value, question_text=a.group.text, answer=letter,
            number_score=ns, letter_score=ls, association_score=as_, segmentation_score=ss,
            overall_score=confidence.overall(ns, ls, as_, ss), status="accepted",
            box=_union([nb, L.box]), number_box=nb, letter_box=L.box, glyph_ids=a.glyph_ids,
            number_glyph_ids=list(a.group.glyph_ids), letter_glyph_id=a.letter_id,
            alternatives=[c for c, _ in L.letter_alternatives(3)], notes=list(a.notes),
        )
        if a.ambiguous:
            pair.notes.append("bu juftlash bilan raqobatlashadigan boshqa variant bor")
        if any(by_id[i].overwritten for i in pair.glyph_ids):
            pair.notes.append("ustidan yozilgan yoki o'chirilgan bo'lishi mumkin")
        if a.group.problem:
            pair.notes.append({"zero": "savol raqami 0", "leading_zero": "son 0 bilan boshlangan",
                               "too_large": "savol raqami 100 dan katta", "too_many_digits": "sonda 3 tadan ko'p raqam",
                               "empty": "son o'qilmadi"}[a.group.problem])
        if a.group.problem or ns < cfg.number_min:
            pair.number_alternatives = number_alternatives(a.group, by_id)
        answers.append(pair)

    # ketma-ketlik: faqat kuchsiz ogohlantirish
    layout = detect([p.box for p in answers], H)
    for i in sequence_anomalies(layout, [p.question for p in answers]):
        answers[i].notes.append("ustundagi qo'shni savollar ketma-ketligiga mos emas")

    # holatlar
    for p in answers:
        if p.question is None:
            p.status = "out_of_range"
        elif expected is not None and p.question > expected:
            p.status = "out_of_range"
            p.notes.append(f"kutilgan savollar soni {expected} dan katta")
        elif min(p.number_score, p.letter_score) < cfg.unreadable_max:
            p.status = "unreadable"
        elif (p.number_score < cfg.number_min or p.letter_score < cfg.letter_min or p.association_score < cfg.association_min
              or p.segmentation_score < cfg.segmentation_min or p.notes):
            p.status = "needs_review"

    duplicates: dict[int, list[int]] = {}
    for p in answers:
        if p.question is not None and p.status != "out_of_range":
            duplicates.setdefault(p.question, []).append(p.pair_id)
    duplicates = {q: ids for q, ids in duplicates.items() if len(ids) > 1}
    for ids in duplicates.values():
        for i in ids:
            answers[i].status = "duplicate"
            answers[i].notes.append("bu savol raqami bir necha marta topildi")

    found = {p.question for p in answers if p.question is not None and p.status != "out_of_range"}
    top = expected if expected is not None else (max(found) if found else 0)
    missing = [q for q in range(1, top + 1) if q not in found]

    unmatched = []
    for i in unmatched_ids:
        g = by_id[i]
        if g.h < 0.35 * H:
            continue
        kind = "orphan_letter" if g.p_letter >= 0.6 else "number_without_letter" if g.p_digit >= 0.6 else "unknown"
        cands = sorted(zip("0123456789ABCD", (round(float(v), 3) for v in g.p)), key=lambda t: -t[1])[:3]
        unmatched.append(Unmatched(i, kind, g.box, cands))

    answers.sort(key=lambda p: (p.question is None, p.question or 0, p.box[1], p.box[0]))
    return Validation(answers, missing, duplicates, unmatched, layout)
