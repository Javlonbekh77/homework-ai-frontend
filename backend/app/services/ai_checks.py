"""Lokal AI (Qwen2.5-VL) asosidagi barcha tekshiruvlar — shablon (doirachali blank) skaneridan tashqari.

Tamoyil: AI faqat rasmni matnga o'tkazadi; hisoblash va solishtirishni iloji boricha kod qiladi.
Ishonchsiz joylar "uncertain" bo'ladi va o'qituvchiga ko'rsatiladi — xato deb taxmin qilinmaydi.

  read_test_answers  qo'lda yozilgan test javoblari ("1a", "10 b") -> {savol: harf}
  grade_test         javoblarni kalit bilan solishtirish
  solve_test_key     savollar varag'idan kalit (AI yechadi, o'qituvchi tasdiqlaydi)
  analyze_source     darslik/varaq sahifasi -> misollar + javob kaliti (kod yechadi, bo'lmasa AI)
  check_written      daftardagi yechimlar -> masalama-masala baho (kalit bilan yoki kalitsiz)
  check_dictation    diktant -> so'zma-so'z farqlar (difflib, AI faqat o'qiydi)
"""

from __future__ import annotations

import difflib
import re
import time
from typing import Iterable

from app.omr import written
from app.services import local_ai

LETTERS = "ABCDE"

# ------------------------------------------------------------------ umumiy


def grade_from_percent(percent: float) -> int:
    """Maktab bahosi (2–5)."""
    return 5 if percent >= 86 else 4 if percent >= 71 else 3 if percent >= 56 else 2


def _norm_answer(s: str) -> str:
    s = written._norm(str(s or "")).lower()
    s = s.replace("$", "").replace("\\frac", "").replace("{", "(").replace("}", ")")
    s = re.sub(r"^\s*(javob|answer|j)\s*[:.\-]?\s*", "", s)
    s = re.sub(r"^\s*[xyz]\s*=\s*", "", s)
    s = re.sub(r"(\d),(\d)", r"\1.\2", s)  # o'nli vergul: "0,5" (ildizlar ", " yoki ";" bilan ajratiladi)
    s = re.sub(r"\s+", "", s).strip(" .;")
    s = re.sub(r"(^|[;,]|va)[xyz]_?\(?[12]\)?=", r"\1", s)  # "x1 = 2, x2 = 3" → "2,3"
    s = re.sub(r"^±(\d+(?:\.\d+)?)$", r"\1;-\1", s)
    # birlik yozilgan-yozilmagani farq qilmaydi: "65°" = "65", "5 km" = "5"
    return re.sub(r"(?<=\d)(ming)?(so.?m|km|sm|kg|litr|kun|soat|bet|ta|%|°|\^\(?∘\)?)$", "", s)


def _as_number(s: str) -> float | None:
    s = s.replace(",", ".")
    m = re.fullmatch(r"(-?\d+(?:\.\d+)?)/(-?\d+(?:\.\d+)?)", s)
    if m and float(m.group(2)) != 0:
        return float(m.group(1)) / float(m.group(2))
    try:
        return float(s)
    except ValueError:
        return written._num_eval(s)


def answers_equal(a: str, b: str) -> bool | None:
    """True/False — aniq solishtirildi; None — solishtirib bo'lmadi (o'qituvchi ko'rsin)."""
    x, y = _norm_answer(a), _norm_answer(b)
    if not x or not y:
        return None
    if x == y:
        return True
    # bir nechta ildiz: "2;3" == "3, 2"
    xs, ys = re.split(r"[;,]|va", x), re.split(r"[;,]|va", y)
    if len(xs) > 1 or len(ys) > 1:
        nx, ny = [_as_number(v) for v in xs], [_as_number(v) for v in ys]
        if None not in nx and None not in ny:
            return sorted(nx) == sorted(ny)  # type: ignore[type-var]
    nx, ny = _as_number(x), _as_number(y)
    if nx is not None and ny is not None:
        return abs(nx - ny) < 1e-6
    if written.sp is not None:
        try:
            ex = written.parse_expr(x.replace("·", "*").replace("²", "**2"), transformations=written._TR)
            ey = written.parse_expr(y.replace("·", "*").replace("²", "**2"), transformations=written._TR)
            return bool(written.sp.simplify(ex - ey) == 0)
        except Exception:
            pass
    return None


# ------------------------------------------------------------------ test javoblari (qo'lda yozilgan, blanksiz)

TEST_PROMPT = """Photo of a student's handwritten multiple-choice test answers.
Each item is a question number followed by an answer letter (a-e), like "1a", "10 b", "58.c", "7) d".
Transcribe EVERY item exactly as written, in reading order. Do not guess missing items.
Return JSON: {"items": ["1a", "2c", ...]}"""

# qo'lda yozilgan harflarni model ba'zan boshqa belgiga o'xshatadi
_LETTER_FIX = {"q": "a", "α": "a", "@": "a", "o": "a", "g": "a", "cl": "d", "8": "b", "6": "b", "ь": "b", "с": "c", "а": "a", "е": "e"}
_ITEM = re.compile(r"^\s*\(?(\d{1,3})\s*[.)\-:,]?\s*\)?\s*([a-zA-Zа-яё@α?]{1,2}|[68])?\s*$")


def parse_test_items(items: Iterable[str], question_count: int | None = None, options: str = "ABCD") -> dict:
    """{answers: {"1": "A"|None}, uncertain: [...], raw: [...]} — takror va o'qilmaganlar noaniq."""
    seen: dict[str, set] = {}
    raw = []
    for it in items:
        it = str(it).strip()
        if not it:
            continue
        raw.append(it)
        m = _ITEM.match(it)
        if not m:
            continue
        q, letter = str(int(m.group(1))), (m.group(2) or "").lower()
        letter = _LETTER_FIX.get(letter, letter).upper()
        if question_count and not 1 <= int(q) <= question_count:
            continue
        seen.setdefault(q, set()).add(letter if letter in options.upper() else None)
    answers: dict[str, str | None] = {}
    for q, ls in seen.items():
        answers[q] = next(iter(ls)) if len(ls) == 1 else None
    uncertain = sorted((q for q, a in answers.items() if a is None), key=int)
    return {"answers": answers, "uncertain": uncertain, "raw": raw}


def read_test_answers(raw: bytes, question_count: int | None = None, options: str = "ABCD") -> dict:
    t = time.time()
    data = local_ai.chat_json(TEST_PROMPT, [raw])
    items = data.get("items") or data.get("answers") or []
    if items and isinstance(items[0], dict):  # {"q": 1, "a": "A"} ko'rinishida qaytsa
        items = [f"{x.get('q') or x.get('question') or ''}{x.get('a') or x.get('answer') or ''}" for x in items]
    out = parse_test_items(items, question_count, options)
    out["ms"] = round((time.time() - t) * 1000)
    return out


def grade_test(answers: dict[str, str | None], key: dict[str, str], question_count: int | None = None) -> dict:
    """Savolma-savol: correct | incorrect | missing | uncertain."""
    n = question_count or len(key)
    qs = [str(i) for i in range(1, n + 1)] if question_count else sorted(key, key=lambda k: int(k) if k.isdigit() else 0)
    rows = []
    for q in qs:
        exp = (key.get(q) or "").upper()
        if q not in answers:
            st, got = "missing", ""
        elif answers[q] is None:
            st, got = "uncertain", ""
        else:
            got = answers[q] or ""
            st = "correct" if got == exp else "incorrect"
        rows.append({"question": q, "expected": exp, "answer": got, "status": st})
    c = sum(r["status"] == "correct" for r in rows)
    total = len(rows) or 1
    pct = round(c * 100 / total, 1)
    return {
        "rows": rows, "total": len(rows), "correct": c,
        "incorrect": sum(r["status"] == "incorrect" for r in rows),
        "missing": sum(r["status"] == "missing" for r in rows),
        "uncertain": sum(r["status"] == "uncertain" for r in rows),
        "percent": pct, "score": grade_from_percent(pct),
    }


KEY_PROMPT = """Photo of a multiple-choice math test (questions with options A-E).
For EACH question: read it, solve it, and give the correct option letter. If you cannot read or solve it, use "?".
Return JSON: {"key": [{"q": 1, "answer": "B"}, ...]}"""


def solve_test_key(raws: list[bytes], question_count: int | None = None, options: str = "ABCD") -> dict:
    """Savollar varag'idan kalit. Ishonchsiz: o'qituvchi tasdiqlashi shart (UI shunday ko'rsatadi)."""
    key: dict[str, str] = {}
    for raw in raws:
        for it in local_ai.chat_json(KEY_PROMPT, [raw]).get("key", []):
            if not isinstance(it, dict):
                continue
            try:
                q = str(int(str(it.get("q") or it.get("question")).strip(". )")))
            except (TypeError, ValueError):
                continue
            a = str(it.get("answer") or "").strip().upper()[:1]
            if a in options.upper() and (not question_count or int(q) <= question_count):
                key.setdefault(q, a)
    return {"key": key}


# ------------------------------------------------------------------ darslik sahifasi -> misollar va kalit

SOURCE_PROMPT = """Photo of a math textbook or worksheet page (Uzbek, Latin script).
List EVERY numbered exercise on the page{which}.
For each exercise give: its number, the full exercise text exactly as printed (math as plain text: x^2, a/b, sqrt(x)),
and your final answer if you can solve it (empty string if not sure). Do NOT use LaTeX.
Return JSON: {{"problems": [{{"number": "142", "text": "...", "answer": "..."}}]}}"""


def delatex(text: str) -> str:
    """Model ba'zan LaTeX yozadi: \\frac{x}{2} -> (x)/(2), \\cdot -> ·, \\sqrt{x} -> sqrt(x), $ olib tashlanadi."""
    s = text.replace("$", "").replace("\\left", "").replace("\\right", "")
    for _ in range(3):  # ichma-ich kasrlar
        s = re.sub(r"\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}", r"(\1)/(\2)", s)
    s = re.sub(r"\\sqrt\s*\{([^{}]*)\}", r"sqrt(\1)", s)
    s = s.replace("\\cdot", "·").replace("\\times", "·").replace("\\div", ":").replace("\\pm", "±")
    s = re.sub(r"\^\{([^{}]*)\}", r"^\1", s)
    s = re.sub(r"\(([a-z0-9]+)\)/\(([a-z0-9]+)\)", r"\1/\2", s)  # (x)/(2) -> x/2 (oddiy hollarda)
    return re.sub(r"\s+", " ", s).strip()


def _code_solve(text: str) -> str | None:
    """Tenglama yoki sof hisob bo'lsa — kod yechadi (AI'dan ishonchliroq)."""
    s = written._norm(text).replace("^", "²" if "^2" in text else "^")
    s = re.sub(r"^\s*\d+\s*[).]\s*", "", s)
    s = re.sub(r"(?i)(tenglamani yeching|hisoblang|ifodaning qiymatini toping)[:.]?", "", s).strip(" .:")
    eq = written._parse_eq(s)
    if eq is not None:
        x, sol = eq
        if sol:
            vals = sorted(sol, key=lambda v: float(v) if v.is_real else 0)
            return f"{x} = " + "; ".join(str(v) for v in vals)
    expr = s.rstrip("=? ").replace(":", "/")
    v = written._num_eval(expr)
    if v is not None and "=" not in expr:
        return str(int(v)) if v == int(v) else f"{v:g}"
    return None


def wanted_numbers(instruction: str) -> set[str] | None:
    """"3, 5, 7-10" -> {"3","5","7","8","9","10"}; raqam bo'lmasa None (hammasi olinadi)."""
    found: set[str] = set()
    for a, b in re.findall(r"(\d{1,4})\s*(?:[-–—]\s*(\d{1,4}))?", instruction or ""):
        lo, hi = int(a), int(b or a)
        if hi < lo or hi - lo > 200:
            hi = lo
        found |= {str(n) for n in range(lo, hi + 1)}
    return found or None


def analyze_source(raws: list[bytes], instruction: str = "") -> dict:
    t = time.time()
    want = wanted_numbers(instruction)
    which = f" (the teacher needs exercises: {instruction.strip()})" if instruction.strip() else ""
    problems, seen = [], set()
    for raw in raws:
        data = local_ai.chat_json(SOURCE_PROMPT.format(which=which), [raw])
        for p in data.get("problems", []) or []:
            if not isinstance(p, dict):
                continue
            num = str(p.get("number") or len(problems) + 1).strip(" .)№#")
            text = delatex(str(p.get("text") or "").strip())
            if not text or num in seen:
                continue
            seen.add(num)
            ai_ans = delatex(str(p.get("answer") or "").strip())
            code = _code_solve(text)
            if code:
                ans, conf, steps, unread = code, 0.95, ["Kod (sympy) bilan yechildi", f"Javob: {code}"], []
            elif ai_ans:
                ans, conf, steps, unread = ai_ans, 0.6, ["AI yechimi — tekshirib tasdiqlang", f"Javob: {ai_ans}"], []
            else:
                ans, conf, steps, unread = "", 0.3, [], ["Javobni AI topa olmadi — qo'lda kiriting"]
            problems.append({"problem_number": num, "problem_text": text, "correct_answer": ans,
                             "solution_steps": steps, "unreadable_parts": unread, "confidence": conf})
    if want:  # o'qituvchi aytgan raqamlar; model boshqacha raqamlagan bo'lsa — hammasini qoldiramiz
        picked = [p for p in problems if p["problem_number"] in want]
        problems = picked or problems
    return {"problems": problems, "model": local_ai.MODEL, "ms": round((time.time() - t) * 1000)}


# ------------------------------------------------------------------ daftardagi yechimlar

def _final_answer(rows: list[dict]) -> str:
    for r in reversed(rows):
        txt = written._norm(r["text"])
        m = re.search(r"(?i)javob\s*[:.]?\s*(.+)$", txt)
        if m:
            return m.group(1).strip()
        if "=" in txt:
            return txt.rsplit("=", 1)[1].strip()
        nums = re.findall(r"-?\d+(?:[.,/]\d+)?", txt)
        if nums:
            return nums[-1]
    return ""


def _status(verdict: str) -> str:
    return {"correct": "correct", "wrong": "incorrect"}.get(verdict, "uncertain")


def check_written(raw: bytes, key: list[dict] | None = None) -> dict:
    """Natija EvaluatedProblem shaklida (web/backend sxemasi bilan bir xil) + umumiy hisob.
    key: [{problem_number, correct_answer}] — bo'lsa yakuniy javob kalit bilan solishtiriladi."""
    base = written.read_written(raw)
    rows, groups = base["rows"], base["problems"]
    by_num = {g["number"]: g for g in groups}
    out = []

    def steps(g):
        return [rows[i]["text"] for i in g["rows"]]

    def code_errors(g):
        return [{"step": rows[i]["text"], "description": rows[i]["note"] or "Xato", "suggestion": "Shu qadamni qayta hisoblang"}
                for i in g["rows"] if rows[i]["ok"] is False]

    if key:
        used = set()
        for idx, k in enumerate(key):
            num = str(k.get("problem_number", idx + 1))
            exp = str(k.get("correct_answer") or "")
            g = by_num.get(num)
            if g is None and len(groups) == len(key):  # raqamlar o'qilmagan, lekin soni mos — tartib bo'yicha
                g = groups[idx]
            if g is None:
                out.append({"problem_number": num, "expected_answer": exp, "student_answer": "", "student_steps": [],
                            "status": "missing", "errors": [], "unreadable_parts": [], "feedback": "Daftarda topilmadi", "confidence": 0.7})
                continue
            used.add(id(g))
            got = _final_answer([rows[i] for i in g["rows"]])
            eq = answers_equal(got, exp) if exp else None
            errs = code_errors(g)
            if eq is True:
                st, fb = "correct", "Javob to'g'ri" + (" (oraliq hisobda xato bor)" if errs else "")
            elif eq is False:
                st, fb = "incorrect", f"Javob {exp} bo'lishi kerak"
            else:
                st, fb = _status(g["verdict"]), g["reason"] or "Javobni kalit bilan solishtirib bo'lmadi — tekshiring"
                if st == "correct":
                    st = "uncertain"  # kalit bilan tasdiqlanmagan
            out.append({"problem_number": num, "expected_answer": exp, "student_answer": got, "student_steps": steps(g),
                        "status": st, "errors": errs if st != "correct" else [], "unreadable_parts": [],
                        "feedback": fb, "confidence": 0.9 if eq is not None else 0.5})
    else:
        for g in groups:
            st = _status(g["verdict"])
            # kalit yo'q: kod xatoni topgan bo'lsa, to'g'ri javobni uning izohidan olamiz ("to'g'risi x = 14")
            note = next((rows[i]["note"] for i in g["rows"] if rows[i]["ok"] is False and rows[i]["note"]), "") or ""
            m = re.search(r"to.g.risi\s+(.+)$", note)
            out.append({"problem_number": g["number"], "expected_answer": m.group(1).strip() if m else "", "student_answer": _final_answer([rows[i] for i in g["rows"]]),
                        "student_steps": steps(g), "status": st, "errors": code_errors(g), "unreadable_parts": [],
                        "feedback": g["reason"] or ("To'g'ri" if st == "correct" else "Tekshiring" if st == "uncertain" else "Xato bor"),
                        "confidence": 0.9 if g["by"] == "code" and st != "uncertain" else 0.55})

    total = len(out)
    cnt = {s: sum(p["status"] == s for p in out) for s in ("correct", "incorrect", "missing", "uncertain")}
    pct = round(cnt["correct"] * 100 / total, 1) if total else 0.0
    wrong = [p["problem_number"] for p in out if p["status"] == "incorrect"]
    feedback = ("Hammasi to'g'ri, barakalla!" if total and cnt["correct"] == total
                else f"{total} ta masaladan {cnt['correct']} tasi to'g'ri." + (f" Xato: {', '.join(wrong)}." if wrong else "")
                + (f" {cnt['uncertain']} tasini o'qituvchi ko'radi." if cnt["uncertain"] else ""))
    return {
        "model": base["model"], "ms": base["ms"], "lines": [r["text"] for r in rows], "problems": out,
        "total_problems": total, "correct_count": cnt["correct"], "incorrect_count": cnt["incorrect"],
        "missing_count": cnt["missing"], "uncertain_count": cnt["uncertain"],
        "percent": pct, "score": grade_from_percent(pct) if total else None, "general_feedback": feedback,
    }


# ------------------------------------------------------------------ rasm ustida belgilar (✓/✗)

LOCATE_PROMPT = """Photo of a student's handwritten work. It has {n} numbered {what}: {labels}.
Each one starts with its handwritten number (maybe circled, boxed or followed by ")").
Locate the number label of EVERY one. Return exactly {n} items:
{{"items":[{skeleton}]}}
Use pixel coordinates of the tight box around each number label."""

_BOX = re.compile(r'"label"\s*:\s*"?([^",}]+)"?[^\[\]{}]*?\[\s*(?:\{\s*"?bbox_2d"?\s*:\s*\[)?\s*"?\s*(-?\d+(?:\.\d+)?)\D+?(-?\d+(?:\.\d+)?)\D+?(-?\d+(?:\.\d+)?)\D+?(-?\d+(?:\.\d+)?)')


def parse_boxes(text: str, labels: list[str], width: int, height: int) -> dict[str, list[float]]:
    """Model javobidan {label: [x1,y1,x2,y2]} (0..1 ulushlarda). Model JSON'ni ba'zan buzadi — regex bilan o'qiymiz."""
    want = set(labels)
    out: dict[str, list[float]] = {}
    for m in _BOX.finditer(text):
        lab = m.group(1).strip().rstrip(").")
        if lab not in want or lab in out:
            continue
        x1, y1, x2, y2 = (float(v) for v in m.groups()[1:])
        x1, x2 = sorted((max(0.0, min(x1, width)), max(0.0, min(x2, width))))
        y1, y2 = sorted((max(0.0, min(y1, height)), max(0.0, min(y2, height))))
        if x2 - x1 < 3 or y2 - y1 < 3:
            continue
        out[lab] = [round(x1 / width, 4), round(y1 / height, 4), round(x2 / width, 4), round(y2 / height, 4)]
    return out


def _ink(gray):
    """Qo'lyozma siyohi niqobi: katak chiziqlari, soya va sahifa chetlarisiz."""
    import cv2
    import numpy as np

    # rangli rasmda eng yorug' kanal: och ko'k katak va qizil hoshiya deyarli yo'qoladi, siyoh qoladi
    v = gray.max(axis=2) if gray.ndim == 3 else gray
    m = (cv2.subtract(cv2.medianBlur(v, 31), v) > 38).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    h, w = m.shape
    bad = [i for i in range(1, n) if st[i, 3] > 0.22 * h or st[i, 2] > 0.6 * w or st[i, 4] < 14 or (min(st[i, 2], st[i, 3]) <= 2 and st[i, 4] < 40)
           or (st[i, 3] > 0.07 * h and st[i, 2] * 4 < st[i, 3])]
    if bad:
        m[np.isin(lab, bad)] = 0
    return m


def _snap(ink, box):
    """Model bergan qutini raqamning haqiqiy siyohiga yopishtirish."""
    import cv2
    import numpy as np

    h, w = ink.shape
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    pad = int(max(bw, bh) * 0.5)
    X1, Y1, X2, Y2 = max(0, x1 - pad), max(0, y1 - pad), min(w, x2 + pad), min(h, y2 + pad)
    n, _, st, _ = cv2.connectedComponentsWithStats(ink[Y1:Y2, X1:X2], 8)
    keep = [(X1 + sx, Y1 + sy, X1 + sx + sw, Y1 + sy + sh) for sx, sy, sw, sh, a in st[1:]
            if a >= 12 and x1 - pad * .2 <= X1 + sx + sw / 2 <= x2 + pad * .2 and y1 - pad * .2 <= Y1 + sy + sh / 2 <= y2 + pad * .2]
    if not keep:
        return box
    k = np.array(keep)
    nb = [int(k[:, 0].min()), int(k[:, 1].min()), int(k[:, 2].max()), int(k[:, 3].max())]
    return nb if (nb[2] - nb[0]) < 2.2 * bw + 8 and (nb[3] - nb[1]) < 2.2 * bh + 8 else box


def _line_end(ink, box):
    """Raqam turgan qatorning oxiri (o'qituvchi belgini shu yerga qo'yadi). Qiyshiq qatorni kuzatib boradi."""
    import numpy as np

    h, w = ink.shape
    x1, y1, x2, y2 = box
    bh = max(12, y2 - y1)
    step, maxgap, win = max(6, int(w * 0.02)), int(w * 0.11), 0.5 * bh
    y0 = yc = (y1 + y2) / 2
    xr, gap, x = None, 0, x2 + 2
    while x < w:
        a, b = int(max(0, yc - win)), int(min(h, yc + win))
        ch = ink[a:b, x:x + step]
        rows = np.where(ch.sum(1) > 0)[0]
        if len(rows) >= 3 and ch.sum() >= 18:
            xr, gap = x + int(np.where(ch.any(0))[0].max()), 0
            yc = min(max(0.8 * yc + 0.2 * (a + float(np.median(rows))), y0 - 0.7 * bh), y0 + 0.7 * bh)
        else:
            gap += step
            if gap > maxgap:
                break
        x += step
    return (xr, int(yc)) if xr is not None and xr > x2 + bh else None


def refine_marks(small: bytes, boxes: dict[str, list[float]]) -> dict[str, dict]:
    """{label: {"box": raqam qutisi, "at": belgi nuqtasi (qator oxiri) yoki None}} — hammasi 0..1."""
    import cv2
    import numpy as np

    img = cv2.imdecode(np.frombuffer(small, np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    ink = _ink(img)
    out: dict[str, dict] = {}
    for lab, (a, b, c, d) in boxes.items():
        px = [int(a * w), int(b * h), int(c * w), int(d * h)]
        try:
            px = _snap(ink, px)
            end = _line_end(ink, px)
        except Exception:  # aniqlashtirib bo'lmasa model qutisi qoladi
            end = None
        out[lab] = {"box": [round(px[0] / w, 4), round(px[1] / h, 4), round(px[2] / w, 4), round(px[3] / h, 4)],
                    "at": [round(end[0] / w, 4), round(end[1] / h, 4)] if end else None}
    return out


def locate_labels(raw: bytes, labels: list[str], what: str = "Problems") -> tuple[dict[str, dict], bytes]:
    """Har misol/savol raqami qayerda va ✓/✗ qayerga qo'yiladi. Qaytaradi: (joylar 0..1, model ko'rgan JPEG)."""
    import cv2
    import numpy as np

    small = local_ai.shrink(raw)
    labels = [str(x) for x in labels if str(x).strip()][:60]
    if not labels:
        return {}, small
    img = cv2.imdecode(np.frombuffer(small, np.uint8), cv2.IMREAD_GRAYSCALE)
    h, w = img.shape[:2]
    skeleton = ", ".join(f'{{"label":"{lab}","bbox_2d":[x1,y1,x2,y2]}}' for lab in labels)
    prompt = LOCATE_PROMPT.format(n=len(labels), what=what.lower(), labels=", ".join(labels), skeleton=skeleton)
    text = local_ai.chat(prompt, [small], fmt="json", max_tokens=40 * len(labels) + 80, timeout=180)
    return refine_marks(small, parse_boxes(text, labels, w, h)), small


# ------------------------------------------------------------------ diktant

DICTATION_PROMPT = """Photo of a student's handwritten dictation (Uzbek, Latin script).
Transcribe the text EXACTLY as the student wrote it, including spelling and punctuation mistakes. Never correct anything.
Return JSON: {"text": "..."}"""

_WORD = re.compile(r"[\wʻʼ'‘’`-]+|[.,!?;:—]", re.UNICODE)


def _words(s: str) -> list[str]:
    return _WORD.findall(s.replace("‘", "ʻ").replace("’", "ʼ").replace("`", "ʻ"))


def diff_dictation(original: str, student: str) -> list[dict]:
    a, b = _words(original), _words(student)
    errors = []

    def kind(o: str, s: str) -> str:
        if o in ".,!?;:—" or s in ".,!?;:—":
            return "punctuation"
        if o.lower() == s.lower():
            return "capitalization"
        return "spelling" if difflib.SequenceMatcher(None, o.lower(), s.lower()).ratio() >= 0.6 else "wrong_word"

    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [w.lower() for w in a], [w.lower() for w in b], autojunk=False).get_opcodes():
        if op == "equal":
            for o, s in zip(a[i1:i2], b[j1:j2]):
                if o != s:  # faqat katta/kichik harf farqi
                    errors.append({"original_text": o, "student_text": s, "error_type": "capitalization"})
        elif op == "replace":
            for k in range(max(i2 - i1, j2 - j1)):
                o = a[i1 + k] if i1 + k < i2 else ""
                s = b[j1 + k] if j1 + k < j2 else ""
                if o and s:
                    errors.append({"original_text": o, "student_text": s, "error_type": kind(o, s)})
                elif o:
                    errors.append({"original_text": o, "student_text": "", "error_type": "punctuation" if o in ".,!?;:—" else "missing_word"})
                else:
                    errors.append({"original_text": "", "student_text": s, "error_type": "punctuation" if s in ".,!?;:—" else "extra_word"})
        elif op == "delete":
            errors += [{"original_text": o, "student_text": "", "error_type": "punctuation" if o in ".,!?;:—" else "missing_word"} for o in a[i1:i2]]
        elif op == "insert":
            errors += [{"original_text": "", "student_text": s, "error_type": "punctuation" if s in ".,!?;:—" else "extra_word"} for s in b[j1:j2]]
    return errors


def check_dictation(raw: bytes, original: str) -> dict:
    student = str(local_ai.chat_json(DICTATION_PROMPT, [raw]).get("text") or "").strip()
    errors = diff_dictation(original, student)
    n = max(1, len([w for w in _words(original) if w not in ".,!?;:—"]))
    pct = max(0.0, round(100 - len(errors) * 100 / n * 2, 1))  # har xato ~2 so'z qiymatida
    return {"student_text": student, "errors": errors, "total_errors": len(errors), "percent": pct}
