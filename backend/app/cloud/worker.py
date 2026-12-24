"""AI tekshiruvchi (o'qituvchi kompyuterida): topshirilgan ishlarni lokal Qwen bilan tekshiradi.

Oqim: Firestore'da status == "submitted" → "checking" (bitta worker oladi) → sahifalar R2'dan
to'g'ridan-to'g'ri shu kompyuterga o'qiladi (yoki Firestore'ning pages hujjatidan) → lokal Ollama tekshiradi → natija va baho yoziladi →
o'quvchiga bildirishnoma. Rasm tashqi AI xizmatiga chiqmaydi.

Yoqish: omr_server'ni CLOUD_WORKER=1 bilan ishga tushiring (Firebase va R2 kalitlari env'da bo'lsin).
Loglarda faqat hujjat ID'lari bor: ism ham, rasm ham yo'q.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Callable

from google.cloud import firestore as gfs

from . import fb, r2

log = logging.getLogger("smartcheck.worker")

MAX_TRIES = 3
RANK = {"correct": 3, "incorrect": 2, "uncertain": 1, "missing": 0}

Checker = Callable[[bytes, list[dict] | None], dict]


def _default_checker(raw: bytes, key: list[dict] | None) -> dict:
    from app.services.ai_checks import check_written

    return check_written(raw, key)


def _answers_result(answers: dict, key: list[dict]) -> list[dict]:
    """Rasmsiz topshiriq (javoblar matn ko'rinishida): kalit bilan to'g'ridan-to'g'ri solishtiramiz."""
    from app.services.ai_checks import answers_equal

    out = []
    for k in key:
        num, exp = str(k.get("problem_number", "")), str(k.get("correct_answer") or "")
        got = str(answers.get(num) or "").strip()
        eq = answers_equal(got, exp) if got and exp else None
        st = "missing" if not got else "correct" if eq else "incorrect" if eq is False else "uncertain"
        out.append({"problem_number": num, "expected_answer": exp, "student_answer": got, "student_steps": [], "status": st,
                    "errors": [], "unreadable_parts": [], "feedback": "", "confidence": 0.95 if eq is not None else 0.5})
    return out


def grade(problems: list[dict]) -> dict:
    from app.services.ai_checks import grade_from_percent

    total = len(problems)
    cnt = {s: sum(p["status"] == s for p in problems) for s in RANK}
    pct = cnt["correct"] * 100 / total if total else 0
    wrong = [p["problem_number"] for p in problems if p["status"] == "incorrect"]
    feedback = ("Daftardan masala topilmadi — rasmni yorug'roq joyda, to'liq qilib qayta oling." if not total
                else "Hammasi to'g'ri, barakalla!" if cnt["correct"] == total
                else f"{total} ta masaladan {cnt['correct']} tasi to'g'ri." + (f" Xato: {', '.join(wrong)}." if wrong else "")
                + (f" {cnt['uncertain']} tasini o'qituvchi ko'radi." if cnt["uncertain"] else ""))
    return {
        "problems": problems, "total_problems": total, "correct_count": cnt["correct"], "incorrect_count": cnt["incorrect"],
        "missing_count": cnt["missing"], "uncertain_count": cnt["uncertain"], "score": grade_from_percent(pct) if total else None,
        "general_feedback": feedback, "status": "needs_review" if cnt["uncertain"] or not total else "checked",
    }


def _read_page(ref, key: str, student_id: str | None) -> bytes | None:
    """Sahifa rasmi: "fs:N" — topshiriqning pages/N hujjatida, aks holda R2'da."""
    if key.startswith("fs:"):
        snap = ref.collection("pages").document(key[3:]).get()
        return bytes(snap.get("data")) if snap.exists else None
    return r2.read(key) if r2.owner(key) == student_id else None


def _claim(db, ref) -> dict | None:
    """Faqat bitta worker oladi: submitted → checking (tranzaksiya)."""
    tx = db.transaction()

    @gfs.transactional
    def run(tx):
        snap = ref.get(transaction=tx)
        d = snap.to_dict() if snap.exists else None
        if not d or d.get("status") != "submitted" or d.get("ai_tries", 0) >= MAX_TRIES:
            return None
        tx.update(ref, {"status": "checking", "ai_tries": d.get("ai_tries", 0) + 1, "checking_at": datetime.now(timezone.utc)})
        return d

    return run(tx)


def process(ref, check: Checker = _default_checker) -> bool:
    db = fb.db()
    d = _claim(db, ref)
    if d is None:
        return False
    cid, sid = ref.parent.parent.id, ref.id
    try:
        key_snap = db.document(f"classes/{cid}/homeworks/{d['homework_id']}/private/key").get()
        key = [{"problem_number": str(p.get("problem_number")), "correct_answer": str(p.get("correct_answer") or "").replace("$", "")}
               for p in (key_snap.to_dict() or {}).get("problems", [])] if key_snap.exists else []
        raws = (_read_page(ref, str(p.get("key", "")), d.get("student_id")) for p in d.get("pages") or [])
        pages = [raw for raw in raws if raw]
        if pages:
            best: dict[str, dict] = {}
            for raw in pages:
                for p in check(raw, key or None)["problems"]:
                    cur = best.get(p["problem_number"])
                    if cur is None or RANK[p["status"]] > RANK[cur["status"]]:
                        best[p["problem_number"]] = p
            problems = list(best.values())
        elif d.get("answers") and key:
            problems = _answers_result(d["answers"], key)
        else:
            problems = []
        res = grade(problems)
        ref.update({**res, "checked_at": datetime.now(timezone.utc).isoformat(), "checked_by": "ai"})
        if res["score"] is not None:
            db.collection("users").document(d["student_id"]).collection("notifications").add({
                "kind": "result", "role": "student", "read": False, "at": datetime.now(timezone.utc),
                "title": "Natija tayyor", "body": f"{d.get('homework_title', 'Vazifa')}: {res['score']} baho",
                "href": f"/student/results/{cid}~{sid}",
            })
        log.info("worker.checked class=%s sub=%s status=%s", cid, sid, res["status"])
        return True
    except Exception as exc:  # AI yoki tarmoq xatosi: keyinroq qayta urinamiz
        # oxirgi urinish ham bo'lmasa navbatda qolib ketmasin: o'qituvchi o'zi ko'radi
        last = d.get("ai_tries", 0) + 1 >= MAX_TRIES
        ref.update({"status": "needs_review" if last else "submitted", "ai_error": type(exc).__name__})
        log.warning("worker.failed class=%s sub=%s err=%s", cid, sid, type(exc).__name__)
        return False


def pending(limit: int = 10):
    q = fb.db().collection_group("submissions").where(filter=gfs.FieldFilter("status", "==", "submitted")).limit(limit)
    return [s.reference for s in q.stream() if s.to_dict().get("ai_tries", 0) < MAX_TRIES]


def release_stuck(minutes: float = 15) -> int:
    """Kompyuter tekshiruv o'rtasida o'chgan bo'lsa, ish "checking" da qolib ketadi: navbatga qaytaramiz."""
    limit = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    n = 0
    for s in fb.db().collection_group("submissions").where(filter=gfs.FieldFilter("status", "==", "checking")).stream():
        d = s.to_dict()
        at = d.get("checking_at")
        if at is None or at <= limit:
            s.reference.update({"status": "submitted", "ai_tries": max(0, d.get("ai_tries", 1) - 1)})
            n += 1
    return n


def ai_ready() -> bool:
    """Lokal model yoqilganmi: o'chiq bo'lsa urinishlarni bekorga sarflamaymiz."""
    from app.services import local_ai

    return bool(local_ai.status()["ok"])


def run_once(check: Checker = _default_checker) -> int:
    return sum(process(ref, check) for ref in pending())


def start(interval: float = 20.0) -> threading.Thread:
    def loop():
        first = True
        while True:
            try:
                if ai_ready():
                    release_stuck(0 if first else 15)  # yagona tekshiruvchi: yoqilganda qolib ketganlarning hammasi bizniki
                    first = False
                    run_once()
            except Exception as exc:
                log.warning("worker.loop err=%s", type(exc).__name__)
            time.sleep(interval)

    t = threading.Thread(target=loop, name="cloud-worker", daemon=True)
    t.start()
    log.info("worker.started interval=%ss", interval)
    return t
