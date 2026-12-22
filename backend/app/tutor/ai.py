"""Lokal AI (Ollama) bilan dars tayyorlash: rasmni o'qish va matnli masala uchun dars rejasi.

Model faqat qisqa reja yozadi ({title, steps:[{say, math, note}], answer}); koordinatalar `layout`da.
Javob JSON Schema bilan cheklangan (Ollama `format`), keyin tekshiriladi; xato bo'lsa — 2 marta qayta.
"""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path

from app.services import local_ai

from .scenario import MAX_SAY_WORDS, _FOREIGN
from .solver import Beat, Lesson, check_equalities

log = logging.getLogger("tutor")
PROMPTS = Path(__file__).with_name("prompts")
TEXT_MODEL = os.getenv("TUTOR_TEXT_MODEL")  # bo'lmasa — OMR_VLM_MODEL (qwen2.5vl:7b)
RETRIES = 2

PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "topic": {"type": "string"},
        "steps": {
            "type": "array",
            "minItems": 2,
            "maxItems": 8,
            "items": {
                "type": "object",
                "properties": {"say": {"type": "string"}, "math": {"type": "string"}, "note": {"type": "string"}},
                "required": ["say", "math", "note"],
            },
        },
        "answer": {"type": "string"},
    },
    "required": ["title", "topic", "steps", "answer"],
}

READ_SCHEMA = {"type": "object", "properties": {"problem": {"type": "string"}}, "required": ["problem"]}


def _prompt(name: str) -> str:
    return (PROMPTS / f"{name}.txt").read_text(encoding="utf-8")


def read_problem(image: bytes) -> str:
    """Rasmdagi masala shartini matnga (rasm diskka yozilmaydi, logga tushmaydi)."""
    data = local_ai.chat_json(_prompt("read"), [image], fmt=READ_SCHEMA, max_tokens=400)
    return str(data.get("problem") or "").strip()


def _clean_say(s: str) -> str:
    s = fix_tex(s).replace(r"\times", "×").replace(r"\cdot", "·").replace(r"\%", "%").replace("\\", "")
    s = re.sub(r"\s+", " ", s.replace("ʻ", "'").replace("‘", "'").replace("’", "'")).strip()
    w = s.split()
    if len(w) > MAX_SAY_WORDS:  # uzun gapni birinchi to'liq gapgacha qisqartiramiz
        cut = " ".join(w[:MAX_SAY_WORDS])
        dot = max(cut.rfind("."), cut.rfind("!"), cut.rfind("?"))
        s = cut[: dot + 1] if dot > 20 else cut + "…"
    return s


_CTRL = {"\t": "\\t", "\x0c": "\\f", "\x08": "\\b", "\r": "\\r", "\n": "\\n"}


def fix_tex(m: str) -> str:
    """JSON'da "\\frac" o'rniga "\\f"+"rac" (form feed) bo'lib qolgan TeX'ni tiklaydi."""
    for k, v in _CTRL.items():
        m = m.replace(k, v)
    m = m.replace(r"\text{%}", "%")
    m = re.sub(r"(?<!\\)%", r"\\%", m)  # KaTeX'da yolg'iz % — izoh boshlanishi
    return m.strip().strip("$").strip()


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower().replace("javob", ""))


def answer_tex(ans: str) -> str:
    """'30 000 so'm' -> 30\\,000\\ \\text{so'm}; 'x = 5' -> x = 5"""
    ans = re.sub(r"(\d)[ \u00a0](?=\d{3}\b)", r"\1", ans.strip())
    math, words = [], []
    for tok in ans.split():
        (words if re.search(r"[^\W\d_]{2,}|'", tok) else math).append(tok)
    out = " ".join(math)
    out = re.sub(r"(\d)(?=(\d{3})+\b)", r"\1\\,", out).replace("%", r"\%")
    if words:
        out = (out + r"\ " if out else "") + r"\text{" + " ".join(words) + "}"
    return out


def tidy(data: dict) -> dict:
    """Model javobini yumshoq tuzatish: TeX belgilarini tiklash, takror qadamlarni olib tashlash, javobni doskaga yozish."""
    steps = []
    for st in data.get("steps") or []:
        st = {"say": str(st.get("say") or ""), "math": fix_tex(str(st.get("math") or "")), "note": str(st.get("note") or "").strip()}
        if steps and (_norm(st["say"]) == _norm(steps[-1]["say"]) or (not st["math"] and _norm(st["say"]) in _norm(steps[-1]["say"]))):
            continue
        steps.append(st)
    # javob aytilgandan keyingi "suvli" qadamlar
    while len(steps) > 2 and not steps[-1]["math"] and not steps[-2]["math"]:
        steps.pop(-2)
    if steps and not steps[-1]["math"] and data.get("answer"):
        steps[-1]["math"] = answer_tex(str(data["answer"]))
    return {**data, "steps": steps[:8]}


def plan_errors(data: dict) -> list[str]:
    errs = []
    steps = data.get("steps") or []
    if not 2 <= len(steps) <= 8:
        errs.append("qadamlar soni 2–8 bo'lishi kerak")
    for i, st in enumerate(steps):
        say = str(st.get("say") or "")
        if len(say.split()) < 3:
            errs.append(f"{i + 1}-qadam: gap juda qisqa")
        if _FOREIGN.search(say) or _FOREIGN.search(str(st.get("note") or "")):
            errs.append(f"{i + 1}-qadam: o'zbek lotin yozuvida emas")
        m = str(st.get("math") or "")
        if m and not check_equalities(m):
            errs.append(f"{i + 1}-qadam: hisobda xato: {m}")
    if steps and not str(steps[-1].get("math") or "").strip():
        errs.append("oxirgi qadamda javob yozilmagan")
    if not str(data.get("answer") or "").strip():
        errs.append("javob yo'q")
    return errs


def to_lesson(data: dict) -> Lesson:
    beats = []
    steps = data["steps"]
    for i, st in enumerate(steps):
        math = fix_tex(str(st.get("math") or "")) or None
        note = str(st.get("note") or "").strip() or None
        beats.append(Beat(_clean_say(str(st["say"])), math=math, note_title="Eslatma" if note else None, note_text=note,
                          answer=i == len(steps) - 1))
    return Lesson(title=str(data.get("title") or "Masalani yechamiz").strip()[:60],
                  topic=str(data.get("topic") or "matematika").strip().lower()[:30],
                  answer=str(data.get("answer") or "").strip()[:60], beats=beats)


def write_plan(problem: str, context: str | None = None, verified: str | None = None) -> Lesson:
    """Model dars rejasini yozadi; xato bo'lsa xatolarni ko'rsatib qayta so'raymiz (RETRIES marta)."""
    prompt = (
        _prompt("plan")
        .replace("{problem}", problem)
        .replace("{context}", f"Qo'shimcha: {context}" if context else "")
        .replace("{verified}", f"- To'g'ri javob (SymPy tekshirgan): {verified}. Shu javobga olib kel." if verified else "")
    )
    last: list[str] = []
    for attempt in range(RETRIES + 1):
        p = prompt if not last else prompt + "\n\nOldingi javobingda xatolar bor edi, ularni tuzat:\n- " + "\n- ".join(last[:6])
        kw = {"fmt": PLAN_SCHEMA, "system": _prompt("system"), "max_tokens": 1800, "num_ctx": 4096}
        if TEXT_MODEL:
            kw["model"] = TEXT_MODEL
        data = local_ai.chat_json(p, None, **kw)
        data = tidy(data) if data else data
        last = plan_errors(data) if data else ["javob JSON emas"]
        log.info("tutor plan: urinish %d, xatolar %d", attempt + 1, len(last))
        if not last:
            return to_lesson(data)
    raise ValueError("Model yaroqli dars yoza olmadi: " + "; ".join(last[:3]))
