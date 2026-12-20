"""Tuzatishlarni qo'llash va baholash. Tanishdan alohida: kalit faqat shu yerda ishlatiladi.

Tasdiqlangan javob:
  * avtomatik "accepted" juftlik, yoki
  * foydalanuvchi "confirm" yoki "set" qilgan juftlik, yoki
  * foydalanuvchi qo'lda qo'shgan javob ("add").
Hal qilinmagan: needs_review / unreadable / duplicate / out_of_range holatidagi va tuzatilmagan juftliklar.
Hal qilinmagan narsa qolsa, baho "yakuniy emas" deb qaytadi.
"""

from __future__ import annotations

from copy import deepcopy

from app.config import ANSWER_LETTERS, MAX_QUESTION

AUTO_OK = {"accepted"}


class CorrectionError(ValueError):
    pass


def validate_correction(c: dict, pair_ids: set[int]) -> dict:
    action = c.get("action")
    if action not in {"confirm", "set", "reject", "add"}:
        raise CorrectionError(f"Noma'lum amal: {action}")
    out: dict = {"action": action}
    if action in {"confirm", "set", "reject"}:
        pid = c.get("pair_id")
        if not isinstance(pid, int) or pid not in pair_ids:
            raise CorrectionError(f"Bunday juftlik yo'q: {pid}")
        out["pair_id"] = pid
    if action in {"set", "add"}:
        q, a = c.get("question"), str(c.get("answer", "")).strip().upper()
        if not isinstance(q, int) or not 1 <= q <= MAX_QUESTION:
            raise CorrectionError("Savol raqami 1 dan 100 gacha bo'lishi kerak")
        if a not in ANSWER_LETTERS:
            raise CorrectionError("Javob A, B, C yoki D bo'lishi kerak")
        out["question"], out["answer"] = q, a
    return out


def effective_answers(result: dict, corrections: list[dict]) -> list[dict]:
    """Xom natija + tuzatishlar -> joriy javoblar ro'yxati. Xom natija o'zgartirilmaydi."""
    pairs = {a["pair_id"]: deepcopy(a) | {"source": "auto", "confirmed": a["status"] in AUTO_OK} for a in result["answers"]}
    manual: list[dict] = []
    for c in corrections:
        act = c["action"]
        if act == "add":
            manual.append({"pair_id": None, "question": c["question"], "answer": c["answer"], "status": "accepted",
                           "source": "manual", "confirmed": True})
            continue
        p = pairs.get(c["pair_id"])
        if p is None:
            continue
        if act == "reject":
            p["rejected"] = True
        elif act == "confirm":
            if p.get("question") is None:
                continue  # raqamsiz juftlikni faqat "set" bilan tasdiqlash mumkin
            p.update(confirmed=True, source="confirmed", rejected=False)
        elif act == "set":
            p.update(question=c["question"], answer=c["answer"], confirmed=True, source="corrected", rejected=False)
    out = [p for p in pairs.values() if not p.get("rejected")] + manual
    out.sort(key=lambda p: (p.get("question") is None, p.get("question") or 0))
    return out


def grade(result: dict, corrections: list[dict], key: dict[int, str], expected: int | None = None) -> dict:
    answers = effective_answers(result, corrections)
    total = expected or result.get("expected_questions") or (max(key) if key else 0)
    by_q: dict[int, list[dict]] = {}
    unresolved_unmapped = []
    for a in answers:
        q = a.get("question")
        if q is None:
            if not a["confirmed"]:
                unresolved_unmapped.append(a)
            continue
        by_q.setdefault(q, []).append(a)

    details, counts = [], {"correct": 0, "incorrect": 0, "unanswered": 0, "unresolved": 0}
    for q in range(1, total + 1):
        items = by_q.get(q, [])
        confirmed = [a for a in items if a["confirmed"]]
        pending = [a for a in items if not a["confirmed"]]
        correct = key.get(q)
        if len(confirmed) == 1 and not pending:
            given = confirmed[0]["answer"]
            st = "correct" if correct and given == correct else "incorrect" if correct else "no_key"
            if st != "no_key":
                counts[st] += 1
            details.append({"question": q, "student": given, "correct": correct, "status": st, "source": confirmed[0]["source"]})
        elif not items:
            counts["unanswered"] += 1
            details.append({"question": q, "student": None, "correct": correct, "status": "unanswered"})
        else:
            counts["unresolved"] += 1
            reason = "duplicate" if len(items) > 1 else items[0]["status"]
            details.append({"question": q, "student": None, "correct": correct, "status": "unresolved", "reason": reason,
                            "candidates": [a["answer"] for a in items]})
    extra = sorted(q for q in by_q if q > total)
    final = counts["unresolved"] == 0 and not unresolved_unmapped
    pct = round(100 * counts["correct"] / total, 1) if total else 0.0
    return {
        "total_questions": total, **counts,
        "unmapped_unresolved": len(unresolved_unmapped),
        "extra_questions": extra,
        "percentage": pct,
        "final": final,
        "note": None if final else "Hal qilinmagan javoblar bor: bu foiz yakuniy emas, avval ko'rib chiqing",
        "details": details,
    }
