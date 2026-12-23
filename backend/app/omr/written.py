"""Nazorat ishi (qo'lda yozilgan yechimlar): rasm -> lokal AI (Ollama, Qwen2.5-VL) -> qatorlar -> kod tekshiruvi.

AI faqat yozuvni matnga o'tkazadi ("xatoni to'g'rilama" ko'rsatmasi bilan). Tekshirishni kod qiladi:
  * hisob:     75602·3+14856·4=72756          -> ❌ (to'g'risi 286230); sm/mm/dm/m birliklari ham
  * tenglama:  boshlang'ich tenglama -> har bir keyingi qadam teng kuchlimi (yechimlar to'plami bir xil)
               -> "x=..." javobi to'g'rimi. Xato qaysi qadamda paydo bo'lgani ko'rsatiladi.
Matnli qatorlar (so'zlar) baholanmaydi — o'qituvchi ko'radi.

Sozlash: OLLAMA_URL (standart http://127.0.0.1:11434), OMR_VLM_MODEL (standart qwen2.5vl:7b).
"""

from __future__ import annotations

import json
import re
import time

try:  # tenglamalar uchun; yo'q bo'lsa faqat hisoblar tekshiriladi
    import sympy as sp
    from sympy.parsing.sympy_parser import implicit_multiplication_application, parse_expr, standard_transformations

    _TR = standard_transformations + (implicit_multiplication_application,)
except ImportError:  # pragma: no cover
    sp = None

from app.services import local_ai
from app.services.local_ai import VlmUnavailable  # noqa: F401  (eski importlar uchun)

OLLAMA_URL = local_ai.OLLAMA_URL
MODEL = local_ai.MODEL

PROMPT = """This is a photo of a student's handwritten math notebook page (Uzbek language, Latin script).
Transcribe EVERY line exactly as the student wrote it, top to bottom.
Rules:
- Copy exactly what is written, even if the math is WRONG. Never correct or compute anything.
- Use · for multiplication dots, / for fractions (a/b), ² for squares, - for minus.
- Keep Uzbek words as written.
Return JSON: {"lines": ["line 1", "line 2", ...]}"""


# ------------------------------------------------------------------ AI: rasm -> qatorlar


def transcribe(raw: bytes, timeout: float = 180) -> list[str]:
    content = local_ai.chat(PROMPT, [raw], timeout=timeout)
    try:
        lines = json.loads(content).get("lines", [])
    except (ValueError, AttributeError):
        lines = content.splitlines()
    return [str(x).strip() for x in lines if str(x).strip()]


# ------------------------------------------------------------------ kod: tekshirish


def _norm(s: str) -> str:
    for a, b in (("×", "·"), ("*", "·"), ("⋅", "·"), ("•", "·"), ("−", "-"), ("–", "-"), (":", "/"), ("^2", "²")):
        s = s.replace(a, b)
    return s.strip()


_UNIT = {"mm": 1, "sm": 10, "cm": 10, "dm": 100, "m": 1000}
_LEN = re.compile(r"(\d+)\s*(mm|sm|cm|dm|m)\b", re.I)


def _lengths_to_mm(side: str) -> str | None:
    """'9cm 2mm' -> '(92)'; birlik bo'lmasa None. Birliklar ketma-ket qo'shiladi."""
    if not _LEN.search(side):
        return None
    out = re.sub(r"((?:\d+\s*(?:mm|sm|cm|dm|m)\b\s*·?\s*)+)", lambda m: "(" + str(sum(int(n) * _UNIT[u.lower()] for n, u in _LEN.findall(m.group(1)))) + ")", side, flags=re.I)
    return out


def _num_eval(expr: str) -> float | None:
    e = expr.replace("·", "*").replace(" ", "")
    if not re.fullmatch(r"[\d*/+\-().]+", e) or not re.search(r"\d", e):
        return None
    try:
        return float(eval(e, {"__builtins__": {}}))  # faqat raqam va amal belgilari (regex bilan tekshirilgan)
    except Exception:
        return None


def check_arith(line: str) -> dict | None:
    """'a·b+c=d' yoki uzunlik birliklari bilan: {ok, expected}. Tekshirib bo'lmasa None."""
    s = _norm(line)
    s = re.sub(r"^[^=]*?\b[a-zA-Z'ʻʼ]+\s*[;:]?\s*=", "", s) if re.match(r"^[A-Za-zʻʼ']{3,}", s) else s  # "Ikkinchisi = ..." -> "..."
    parts = [p for p in s.split("=") if p.strip()]
    if len(parts) < 2 or re.search(r"[a-ln-zA-LN-Z]", re.sub(r"(mm|sm|cm|dm|m)\b", "", s, flags=re.I)):
        return None
    vals = []
    unit = False
    for p in parts:
        mm = _lengths_to_mm(p)
        unit |= mm is not None
        v = _num_eval(mm if mm is not None else p)
        if v is None:
            return None
        vals.append(v)
    ok = all(abs(v - vals[0]) < 1e-9 for v in vals[1:])
    exp = vals[0]
    shown = (f"{int(exp // 10)} sm {int(exp % 10)} mm" if unit else (str(int(exp)) if exp == int(exp) else f"{exp:g}"))
    return {"ok": ok, "expected": shown}


_VAR = re.compile(r"(?<![a-zA-Z])[xyz](?![a-zA-Z])")


def _parse_eq(line: str):
    if sp is None:
        return None
    s = _norm(line).replace("·", "*").replace("²", "**2").replace("³", "**3")
    s = re.sub(r"^\s*\(?\d+\s*[).]\s*", "", s)  # "1) " savol raqami
    if s.count("=") != 1 or not _VAR.search(s) or re.search(r"[a-wA-W]", s):
        return None
    left, right = s.split("=")
    try:
        x = sp.Symbol(_VAR.search(s).group(0))
        eq = parse_expr(left, transformations=_TR, local_dict={x.name: x}) - parse_expr(right, transformations=_TR, local_dict={x.name: x})
        return x, set(sp.solve(eq, x))
    except Exception:
        return None


def check_lines(lines: list[str]) -> list[dict]:
    """Har bir qator: {text, kind: arith|equation|answer|text, ok: bool|None, note}."""
    out: list[dict] = []
    chain: set | None = None  # joriy masalaning to'g'ri yechimlari (boshlang'ich tenglamadan)
    for text in lines:
        row = {"text": text, "kind": "text", "ok": None, "note": None}
        lab = _INLINE.match(text)
        if lab:  # "1) 1/2+1/3=5/6": raqam — yangi masala, hisob esa qatorning qolgan qismida
            row["label"] = lab.group(1)
            chain = None
            text = text[lab.end():]
        eq = _parse_eq(text)
        if eq is not None:
            x, sol = eq
            is_answer = bool(re.fullmatch(r"\s*[xyz]\s*=\s*-?[\d./]+\s*", _norm(text).replace("·", "")))
            if is_answer and chain is not None:
                row.update(kind="answer", ok=sol == chain, note=None if sol == chain else f"to'g'risi {x} = {', '.join(map(str, sorted(chain, key=str)))}")
                chain = None
            elif is_answer:
                row.update(kind="answer")
            elif chain is None:
                chain = sol
                row.update(kind="equation", note="masala sharti")
            else:
                ok = sol == chain
                row.update(kind="equation", ok=ok, note=None if ok else "shu qadamda xato: tenglama oldingisiga teng kuchli emas")
            out.append(row)
            continue
        a = check_arith(text)
        if a is not None:
            row.update(kind="arith", ok=a["ok"], note=None if a["ok"] else f"to'g'risi {a['expected']}")
        out.append(row)
    return out


# ------------------------------------------------------------------ masalalar bo'yicha tahlil

_LABEL = re.compile(r"^\s*\(?(\d{1,2})\s*[).|\]]?\s*$")  # alohida turgan savol raqami: "4", "5)", "(6)"
# qator boshidagi savol raqami: "1) 1/2+1/3", "(2) x+3=5", "3. 2+2=4" ("2.5+1" — raqam emas)
_INLINE = re.compile(r"^\s*\(?(\d{1,2})(?:\)\s*|\.\s+)(?=\S)")


def group_problems(rows: list[dict]) -> list[dict]:
    """Qatorlarni masalalarga ajratish (kod, AI'siz): alohida savol raqami yangi masala boshlaydi;
    raqam bo'lmasa — yangi tenglama zanjiri (oldingi masalada javob allaqachon bor bo'lsa)."""
    problems: list[dict] = []
    cur: dict | None = None
    auto = 0
    for i, r in enumerate(rows):
        m = _LABEL.match(r["text"])
        if m and r["kind"] == "text":
            cur = {"number": m.group(1), "rows": []}
            problems.append(cur)
            continue
        if r.get("label"):
            cur = {"number": r["label"], "rows": [i]}
            problems.append(cur)
            continue
        # javob ("x = ...") bilan yopilgan masaladan keyingi qator — yangi masala
        closed = cur is not None and bool(cur["rows"]) and rows[cur["rows"][-1]]["kind"] == "answer" and r["kind"] != "answer"
        if cur is None or closed:
            auto += 1
            cur = {"number": None, "rows": []}
            problems.append(cur)
        cur["rows"].append(i)
    # raqami o'qilmaganlarga tartib raqami (oldingi raqamdan keyingisi)
    last = 0
    for p in problems:
        if p["number"] is None:
            p["number"] = str(last + 1)
        last = int(p["number"]) if p["number"].isdigit() else last
    return [p for p in problems if p["rows"]]


JUDGE_PROMPT = """You are a math teacher checking a student's notebook (Uzbek, grades 3-6).
Below are problems transcribed from the notebook. Lines marked [CODE OK] were already verified by a calculator as arithmetically correct.
For EACH problem decide if the student's solution and final answer are correct for what the problem says.
Use "wrong" ONLY if you can name the concrete mistake. If the problem statement is incomplete, unclear, or you are not sure, use "unclear".
Write "reason" in UZBEK (Latin script), max 12 words, e.g. "Javob to'g'ri", "4 kunda 24000 emas, 48000 bo'lishi kerak", "Shart to'liq o'qilmadi".
Answer in JSON: {"problems": [{"number": "5", "verdict": "correct" | "wrong" | "unclear", "reason": "..."}]}

"""


def _ollama_json(prompt: str, timeout: float = 120) -> dict:
    return local_ai.chat_json(prompt, timeout=timeout)


def judge_problems(rows: list[dict], problems: list[dict], ask_ai=None) -> list[dict]:
    """Har bir masala: {number, rows, verdict: correct|wrong|unclear, by: code|ai, reason}.
    Kod tekshirgan qator xato bo'lsa — masala xato (AI so'ralmaydi). Faqat hisob/tenglamadan iborat
    va hammasi to'g'ri bo'lsa — to'g'ri. Matn qatorlari bor masalalarni AI baholaydi (kod natijasi bilan)."""
    ask_ai = ask_ai or _ollama_json
    out, need_ai = [], []
    for p in problems:
        rs = [rows[i] for i in p["rows"]]
        checked = [r for r in rs if r["ok"] is not None]
        texty = [r for r in rs if r["kind"] == "text"]
        item = {"number": p["number"], "rows": p["rows"], "verdict": "unclear", "by": "code", "reason": None}
        if any(r["ok"] is False for r in checked):
            bad = next(r for r in checked if r["ok"] is False)
            item.update(verdict="wrong", reason=bad["note"])
        elif checked and not texty:
            item.update(verdict="correct")
        else:
            item["by"] = "ai"
            need_ai.append(item)
        out.append(item)
    if need_ai:
        text = ""
        for it in need_ai:
            text += f"Problem {it['number']}:\n"
            for i in it["rows"]:
                r = rows[i]
                text += f"  {r['text']}{'  [CODE OK]' if r['ok'] else ''}\n"
        try:
            ans = ask_ai(JUDGE_PROMPT + text)
        except VlmUnavailable:
            ans = {}
        got = {str(x.get("number")): x for x in ans.get("problems", []) if isinstance(x, dict)}
        for it in need_ai:
            a = got.get(str(it["number"]))
            if a and a.get("verdict") in ("correct", "wrong", "unclear"):
                reason = str(a.get("reason") or "")[:120] or None
                verdict = a["verdict"]
                # "xato" deydi-yu, sababi "tushunarsiz" bo'lsa — ishonmaymiz, o'qituvchi ko'rsin
                if verdict != "unclear" and reason and re.search(r"unclear|not clear|not sure|tushunarsiz|aniq emas|noaniq|o.qilmadi|to.liq emas|ishonch", reason, re.I):
                    verdict = "unclear"
                it.update(verdict=verdict, reason=reason)
            else:
                it.update(verdict="unclear", reason="AI baholay olmadi — o'qituvchi ko'rsin")
    return out


def read_written(raw: bytes) -> dict:
    t = time.time()
    lines = transcribe(raw)
    rows = check_lines(lines)
    problems = judge_problems(rows, group_problems(rows))
    return {
        "model": MODEL,
        "ms": round((time.time() - t) * 1000),
        "rows": rows,
        "problems": problems,
        "summary": {"ok": sum(r["ok"] is True for r in rows), "wrong": sum(r["ok"] is False for r in rows), "checked": sum(r["ok"] is not None for r in rows)},
        "score": {"total": len(problems), "correct": sum(p["verdict"] == "correct" for p in problems),
                  "wrong": sum(p["verdict"] == "wrong" for p in problems), "unclear": sum(p["verdict"] == "unclear" for p in problems)},
    }
