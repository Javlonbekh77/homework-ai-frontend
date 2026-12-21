"""Nazorat ishi (qo'lda yozilgan yechimlar): rasm -> lokal AI (Ollama, Qwen2.5-VL) -> qatorlar -> kod tekshiruvi.

AI faqat yozuvni matnga o'tkazadi ("xatoni to'g'rilama" ko'rsatmasi bilan). Tekshirishni kod qiladi:
  * hisob:     75602·3+14856·4=72756          -> ❌ (to'g'risi 286230); sm/mm/dm/m birliklari ham
  * tenglama:  boshlang'ich tenglama -> har bir keyingi qadam teng kuchlimi (yechimlar to'plami bir xil)
               -> "x=..." javobi to'g'rimi. Xato qaysi qadamda paydo bo'lgani ko'rsatiladi.
Matnli qatorlar (so'zlar) baholanmaydi — o'qituvchi ko'radi.

Sozlash: OLLAMA_URL (standart http://127.0.0.1:11434), OMR_VLM_MODEL (standart qwen2.5vl:7b).
"""

from __future__ import annotations

import base64
import json
import os
import re
import time
import urllib.error
import urllib.request

import cv2
import numpy as np

try:  # tenglamalar uchun; yo'q bo'lsa faqat hisoblar tekshiriladi
    import sympy as sp
    from sympy.parsing.sympy_parser import implicit_multiplication_application, parse_expr, standard_transformations

    _TR = standard_transformations + (implicit_multiplication_application,)
except ImportError:  # pragma: no cover
    sp = None

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
MODEL = os.getenv("OMR_VLM_MODEL", "qwen2.5vl:7b")
MAX_SIDE = 1280

PROMPT = """This is a photo of a student's handwritten math notebook page (Uzbek language, Latin script).
Transcribe EVERY line exactly as the student wrote it, top to bottom.
Rules:
- Copy exactly what is written, even if the math is WRONG. Never correct or compute anything.
- Use · for multiplication dots, / for fractions (a/b), ² for squares, - for minus.
- Keep Uzbek words as written.
Return JSON: {"lines": ["line 1", "line 2", ...]}"""


class VlmUnavailable(RuntimeError):
    pass


# ------------------------------------------------------------------ AI: rasm -> qatorlar


def _shrink(raw: bytes) -> bytes:
    img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Rasmni o'qib bo'lmadi")
    s = MAX_SIDE / max(img.shape[:2])
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    return buf.tobytes()


def transcribe(raw: bytes, timeout: float = 180) -> list[str]:
    body = {
        "model": MODEL, "stream": False, "format": "json", "keep_alive": "10m",
        "options": {"temperature": 0, "num_ctx": 8192},
        "messages": [{"role": "user", "content": PROMPT, "images": [base64.b64encode(_shrink(raw)).decode()]}],
    }
    req = urllib.request.Request(f"{OLLAMA_URL}/api/chat", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            content = json.loads(r.read())["message"]["content"]
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        raise VlmUnavailable(f"Lokal AI ({OLLAMA_URL}) ishlamayapti: {e}") from e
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


def read_written(raw: bytes) -> dict:
    t = time.time()
    lines = transcribe(raw)
    rows = check_lines(lines)
    return {
        "model": MODEL,
        "ms": round((time.time() - t) * 1000),
        "rows": rows,
        "summary": {"ok": sum(r["ok"] is True for r in rows), "wrong": sum(r["ok"] is False for r in rows), "checked": sum(r["ok"] is not None for r in rows)},
    }
