"""Natijani haqiqat bilan solishtirish (benchmark va evaluate skriptlari uchun).

Juft topilgan deb hisoblanadi, agar tanilgan juftning harf ramkasi haqiqiy harf markazini o'z ichiga olsa
(yoki markazga yaqin bo'lsa). Juftlash to'g'ri: tanilgan son ramkasi haqiqiy son markaziga yaqin.
Asosiy ko'rsatkich: aniq juft = son to'g'ri + harf to'g'ri + to'g'ri juftlangan.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class TruthPair:
    question: int
    answer: str
    number_center: tuple[float, float] | None = None
    letter_center: tuple[float, float] | None = None


@dataclass
class PageScore:
    n_truth: int = 0
    detected: int = 0
    letter_ok: int = 0
    number_ok: int = 0
    multi_total: int = 0
    multi_ok: int = 0
    digits_total: int = 0
    digits_ok: int = 0
    assoc_ok: int = 0
    exact: int = 0
    recognized: int = 0
    accepted: int = 0
    accepted_exact: int = 0
    review: int = 0
    extra: int = 0
    full_page_exact: bool = False
    errors: list[str] = field(default_factory=list)


def _inside(c, xywh, slack):
    x, y, w, h = xywh
    return x - slack <= c[0] <= x + w + slack and y - slack <= c[1] <= y + h + slack


def score_page(result: dict, truth: list[TruthPair], use_geometry: bool = True) -> PageScore:
    s = PageScore(n_truth=len(truth))
    answers = result["answers"]
    s.recognized = len(answers)
    s.accepted = sum(a["status"] == "accepted" for a in answers)
    s.review = s.recognized - s.accepted
    used = set()
    for t in truth:
        match = None
        if use_geometry and t.letter_center:
            for i, a in enumerate(answers):
                if i in used:
                    continue
                slack = 0.25 * a["letter_bounding_box"][3]
                if _inside(t.letter_center, a["letter_bounding_box"], slack):
                    match = i
                    break
        else:  # geometriyasiz (haqiqiy suratlar uchun): avval aynan mos juft, keyin shu savol raqami
            for want_answer in (True, False):
                for i, a in enumerate(answers):
                    if i not in used and a["question"] == t.question and (a["answer"] == t.answer or not want_answer):
                        match = i
                        break
                if match is not None:
                    break
        tq = str(t.question)
        if len(tq) > 1:
            s.multi_total += 1
        s.digits_total += len(tq)
        if match is None:
            s.errors.append(f"{t.question}{t.answer}: topilmadi")
            continue
        used.add(match)
        a = answers[match]
        s.detected += 1
        lok = a["answer"] == t.answer
        nok = a["question"] == t.question
        s.letter_ok += lok
        s.number_ok += nok
        if len(tq) > 1:
            s.multi_ok += nok
        if len(a["question_text"]) == len(tq):
            s.digits_ok += sum(x == y for x, y in zip(a["question_text"], tq))
        aok = True
        if use_geometry and t.number_center:
            slack = 0.35 * a["number_bounding_box"][3]
            aok = _inside(t.number_center, a["number_bounding_box"], slack)
        s.assoc_ok += aok
        ex = lok and nok and aok
        s.exact += ex
        if a["status"] == "accepted":
            s.accepted_exact += ex
        if not ex:
            s.errors.append(f"{t.question}{t.answer}: o'qildi {a['question_text']}{a['answer']} ({a['status']}"
                            f"{', juftlash xato' if not aok else ''})")
    s.extra = len([i for i in range(len(answers)) if i not in used])
    s.full_page_exact = s.exact == s.n_truth and s.extra == 0
    return s


def summarize(scores: list[PageScore]) -> dict:
    tot = lambda k: sum(getattr(x, k) for x in scores)  # noqa: E731
    pct = lambda a, b: round(100 * a / b, 1) if b else None  # noqa: E731
    return {
        "pages": len(scores),
        "pairs": tot("n_truth"),
        "detected_%": pct(tot("detected"), tot("n_truth")),
        "digit_accuracy_%": pct(tot("digits_ok"), tot("digits_total")),
        "letter_accuracy_%": pct(tot("letter_ok"), tot("detected")),
        "number_accuracy_%": pct(tot("number_ok"), tot("detected")),
        "multi_digit_accuracy_%": pct(tot("multi_ok"), tot("multi_total")),
        "association_accuracy_%": pct(tot("assoc_ok"), tot("detected")),
        "exact_pair_accuracy_%": pct(tot("exact"), tot("n_truth")),
        "accepted_precision_%": pct(tot("accepted_exact"), tot("accepted")),
        "coverage_%": pct(tot("accepted"), tot("n_truth")),
        "review_rate_%": pct(tot("review"), tot("recognized")),
        "extra_pairs": tot("extra"),
        "full_page_exact_%": pct(sum(x.full_page_exact for x in scores), len(scores)),
    }
