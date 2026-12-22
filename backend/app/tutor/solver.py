"""SymPy: masaladan tenglama yoki ifodani topib, uni qadamma-qadam yechadi.

Model hisob-kitobda adashishi mumkin, shuning uchun:
  * chiziqli va kvadrat tenglamalar, sonli ifodalar shu yerda yechiladi (dars shablondan, model shart emas);
  * model yozgan har bir sonli tenglik `check_equalities` bilan tekshiriladi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

_TR = standard_transformations + (implicit_multiplication_application, convert_xor)
_VARS = "xyzabnmtk"


@dataclass
class Beat:
    """Darsning bitta qadami: aytiladigan gap + doskaga yoziladigan narsa."""

    say: str
    math: str | None = None  # yangi qatorga yoziladigan TeX
    morph: bool = False  # oldingi qatorni shu TeX'ga aylantirish
    note_title: str | None = None
    note_text: str | None = None
    note_tex: str | None = None
    check: bool = False  # tekshiruv qatori (boshqa rangda)
    answer: bool = False  # javob: katta yoziladi va ramkaga olinadi


@dataclass
class Lesson:
    title: str
    topic: str
    answer: str
    beats: list[Beat] = field(default_factory=list)


def normalize(text: str) -> str:
    s = re.sub(r"(?<=\d)[ \u00a0\u202f](?=\d{3}\b)", "", text)  # 40 000 -> 40000
    s = s.replace("−", "-").replace("–", "-").replace("×", "*").replace("·", "*").replace("⋅", "*")
    s = s.replace("÷", "/").replace(":", "/").replace("²", "^2").replace("³", "^3").replace(",", ".")
    return s


_EQ = re.compile(r"[0-9a-z()+\-*/^. ]*[a-z0-9)][0-9a-z()+\-*/^. ]*=[0-9a-z()+\-*/^. ]*[a-z0-9(][0-9a-z()+\-*/^. ]*", re.I)
_EXPR = re.compile(r"[0-9(][0-9()+\-*/^. ]*[0-9)]")


def _parse(s: str, var: sp.Symbol | None = None) -> sp.Expr:
    local = {v: sp.Symbol(v) for v in _VARS}
    return parse_expr(s.strip(), local_dict=local, transformations=_TR, evaluate=False)


def _tex(e) -> str:
    return sp.latex(e)


def _num(v) -> str:
    """Javob matni: butun son, kasr yoki o'nli."""
    v = sp.nsimplify(v)
    if v.is_Integer:
        return str(v)
    if v.is_Rational:
        return f"{v.p}/{v.q}"
    return str(sp.N(v, 6))


def _num_tex(v) -> str:
    v = sp.nsimplify(v)
    return _tex(v) if (v.is_Rational or v.is_Integer) else str(sp.N(v, 6))


def _math_parts(text: str) -> list[str]:
    """Matndagi so'zlarni (2+ harf) ajratuvchiga aylantiradi: qolgan bo'laklar — formulalar."""
    s = normalize(text.lower())
    s = re.sub(r"[a-z\u00C0-\u024F'ʻʼ‘’`]{2,}", "|", s)
    return [p for p in s.split("|") if p.strip()]


def find_equation(text: str) -> tuple[sp.Expr, sp.Expr, sp.Symbol, str] | None:
    for m in (m for part in _math_parts(text) for m in _EQ.finditer(part)):
        raw = m.group(0).strip()
        if raw.count("=") != 1:
            continue
        lhs_s, rhs_s = raw.split("=")
        try:
            lhs, rhs = _parse(lhs_s), _parse(rhs_s)
        except Exception:  # noqa: BLE001 — sympy turli xato tashlaydi
            continue
        syms = (lhs - rhs).free_symbols
        if len(syms) != 1:
            continue
        return lhs, rhs, next(iter(syms)), raw
    return None


def find_expression(text: str) -> tuple[str, sp.Expr] | None:
    best = None
    for m in (m for part in _math_parts(text) for m in _EXPR.finditer(part)):
        raw = m.group(0).strip()
        if not re.search(r"[+\-*/^]", raw):
            continue
        try:
            e = _parse(raw)
        except Exception:  # noqa: BLE001
            continue
        if e.free_symbols:
            continue
        if best is None or len(raw) > len(best[0]):
            best = (raw, e)
    return best


def _side(e: sp.Expr, v: sp.Symbol) -> tuple[sp.Expr, sp.Expr]:
    p = sp.Poly(sp.expand(e), v)
    return p.coeff_monomial(v), p.coeff_monomial(1)


def _pretty(lhs, rhs) -> str:
    """Sarlavha uchun oddiy matn: 3*x + 5 = 20 -> 3x + 5 = 20."""
    t = f"{sp.sstr(lhs)} = {sp.sstr(rhs)}"
    t = re.sub(r"(\d)\*([a-z(])", r"\1\2", t).replace("**", "^").replace("*", "·")
    return t


def _lin_tex(a, b, v) -> str:
    return _tex(sp.expand(a * v + b))


def solve_linear(lhs, rhs, v) -> Lesson | None:
    diff = sp.expand(sp.simplify(lhs) - sp.simplify(rhs))
    if sp.Poly(diff, v).degree() != 1:
        return None
    a, b = _side(lhs, v)
    c, d = _side(rhs, v)
    k, r = a - c, d - b
    x = sp.Rational(r) / k if (k.is_Rational and r.is_Rational) else r / k
    vn = str(v)
    beats: list[Beat] = []
    orig = f"{_tex(lhs)} = {_tex(rhs)}"
    beats.append(Beat(f"Mana tenglamamiz. Maqsad — {vn} ni yolg'iz qoldirish, ya'ni {vn} nechaga tengligini topish.", math=orig))
    expanded = f"{_lin_tex(a, b, v)} = {_lin_tex(c, d, v)}"
    if expanded.replace(" ", "") != orig.replace(" ", ""):
        beats.append(Beat("Avval qavslarni ochib, o'xshash hadlarni jamlaymiz.", math=expanded))
    if c != 0:
        left = f"{_tex(a * v)} {'-' if c > 0 else '+'} {_tex(abs(c) * v)}"
        right = f"{_tex(d)} {'-' if b > 0 else '+'} {_tex(abs(b))}" if b != 0 else _tex(d)
        beats.append(Beat(f"{vn} qatnashgan hadlarni chapga, sonlarni o'ngga o'tkazamiz. Tomon almashgan had ishorasini o'zgartiradi.",
                          math=f"{left} = {right}",
                          note_title="Qoida", note_text="Had tenglikning boshqa tomoniga o'tsa, ishorasi teskarisiga o'zgaradi."))
        beats.append(Beat("Endi har ikki tomonni hisoblaymiz.", math=f"{_tex(k * v)} = {_tex(r)}", morph=True))
    elif b != 0:
        sign = "-" if b > 0 else "+"
        beats.append(Beat(f"{_num(abs(b))} ni o'ng tomonga o'tkazamiz. Tomon almashganda ishorasi {'minusga' if b > 0 else 'plyusga'} aylanadi.",
                          math=f"{_tex(a * v)} = {_tex(d)} {sign} {_tex(abs(b))}",
                          note_title="Qoida", note_text="Had tenglikning boshqa tomoniga o'tsa, ishorasi teskarisiga o'zgaradi."))
        beats.append(Beat("O'ng tomonni hisoblaymiz.", math=f"{_tex(k * v)} = {_tex(r)}", morph=True))
    if k != 1 and k.is_Rational and k.p == 1:
        m = 1 / k
        beats.append(Beat(f"{vn} {_num(m)} ga bo'lingan. Shuning uchun ikkala tomonni {_num(m)} ga ko'paytiramiz.",
                          math=f"{vn} = {_tex(r)} " + r"\cdot " + _tex(m)))
    elif k != 1:
        beats.append(Beat(f"{vn} {_num(k)} ga ko'paytirilgan. Shuning uchun ikkala tomonni {_num(k)} ga bo'lamiz.",
                          math=f"{vn} = " + r"\frac{" + _tex(r) + "}{" + _tex(k) + "}"))
    ans = f"{vn} = {_num_tex(x)}"
    check_l = lhs.subs(v, x)
    beats.append(Beat(f"Tekshiramiz: {vn} o'rniga {_num(x)} ni qo'ysak, ikkala tomon ham {_num(sp.simplify(check_l))} ga teng chiqadi.",
                      math=f"{_tex(sp.simplify(check_l))} = {_tex(sp.simplify(rhs.subs(v, x)))}" + r"\ \checkmark", check=True))
    beats.append(Beat(f"Demak, javob: {vn} {_num(x)} ga teng!", math=ans, answer=True))
    return Lesson(title=f"{pretty} tenglamani yechamiz" if (pretty := _pretty(lhs, rhs)) and len(pretty) < 26 else "Tenglamani yechamiz",
                  topic="tenglamalar", answer=f"{vn} = {_num(x)}", beats=beats)


def _par(n) -> str:
    return f"({_tex(n)})" if n < 0 else _tex(n)


def solve_quadratic(lhs, rhs, v) -> Lesson | None:
    e = sp.expand(sp.simplify(lhs) - sp.simplify(rhs))
    p = sp.Poly(e, v)
    if p.degree() != 2:
        return None
    a, b, c = (p.coeff_monomial(v**2), p.coeff_monomial(v), p.coeff_monomial(1))
    vn = str(v)
    D = b**2 - 4 * a * c
    beats = [
        Beat("Bu kvadrat tenglama. Hamma hadlarni bir tomonga yig'amiz.", math=f"{_tex(e)} = 0"),
        Beat(f"Koeffitsiyentlar: a teng {_num(a)}, b teng {_num(b)}, c teng {_num(c)}. Endi diskriminantni hisoblaymiz.",
             math=f"D = b^2 - 4ac = {_par(b)}^2 - 4 \\cdot {_par(a)} \\cdot {_par(c)}",
             note_title="Diskriminant", note_tex=r"D = b^2 - 4ac"),
        Beat(f"Diskriminant {_num(D)} ga teng.", math=f"D = {_tex(D)}", morph=True),
    ]
    if D < 0:
        beats.append(Beat("Diskriminant manfiy, demak tenglamaning haqiqiy ildizi yo'q.", math=r"D < 0 \Rightarrow \text{ildiz yo'q}", answer=True))
        return Lesson("Kvadrat tenglamani yechamiz", "tenglamalar", "ildiz yo'q", beats)
    roots = sorted(set(sp.solve(e, v)), key=lambda r: float(sp.N(r)))
    beats.append(Beat("Ildizlar formulasiga qo'yamiz.", math=f"{vn} = " + r"\frac{-b \pm \sqrt{D}}{2a}", note_title="Formula", note_tex=r"x = \frac{-b \pm \sqrt{D}}{2a}"))
    ans_tex = ",\\ ".join(f"{vn}_{i + 1} = {_tex(r)}" for i, r in enumerate(roots)) if len(roots) > 1 else f"{vn} = {_tex(roots[0])}"
    ans_txt = ", ".join(_num(r) if r.is_Rational else str(r) for r in roots)
    beats.append(Beat(f"Javob: {vn} {ans_txt.replace(', ', ' va ')} ga teng!", math=ans_tex, answer=True))
    return Lesson("Kvadrat tenglamani yechamiz", "tenglamalar", ans_tex, beats)


def src_tex(raw: str) -> str:
    """O'quvchi yozgan ifodani o'sha tartibda TeX'ga: 1/2 + 1/3 -> \\frac{1}{2} + \\frac{1}{3}."""
    t = re.sub(r"(\d+)\s*/\s*(\d+)", r"\\frac{\1}{\2}", raw.strip())
    t = t.replace("*", r" \cdot ").replace("/", r" : ")
    return re.sub(r"\s*([+\-=])\s*", r" \1 ", t).strip()


_FRAC_TERM = re.compile(r"([+-]?)\s*(\d+)\s*/\s*(\d+)")


def solve_expression(raw: str, e: sp.Expr) -> Lesson | None:
    try:
        val = sp.nsimplify(sp.simplify(e))
    except Exception:  # noqa: BLE001
        return None
    if not val.is_number:
        return None
    src = src_tex(raw)
    beats = [Beat("Mana misolimiz. Uni bosqichma-bosqich hisoblaymiz.", math=src)]
    # faqat kasrlarni qo'shish/ayirish: umumiy maxrajga keltirish qadami
    terms = _FRAC_TERM.findall(raw)
    if len(terms) >= 2 and re.fullmatch(r"\s*\d+\s*/\s*\d+(\s*[+-]\s*\d+\s*/\s*\d+)+\s*", raw):
        dens = [int(d) for _, _, d in terms]
        L = sp.ilcm(*dens)
        if len(set(dens)) > 1:
            parts = []
            for i, (sg, n, d) in enumerate(terms):
                f = r"\frac{" + str(int(n) * L // int(d)) + "}{" + str(L) + "}"
                parts.append(f if i == 0 else f"{sg or '+'} {f}")
            beats.append(Beat(f"Maxrajlar har xil. Ikkala kasrni umumiy maxrajga keltiramiz: umumiy maxraj {L}.",
                              math=" ".join(parts), morph=True,
                              note_title="Umumiy maxraj", note_text=f"Maxrajlarning eng kichik umumiy karralisi — {L}."))
    beats.append(Beat(f"Hisoblasak, {_num(val)} chiqadi.", math=f"{beats[-1].math} = {_num_tex(val)}"))
    beats.append(Beat(f"Javob: {_num(val)}!", math=_num_tex(val), answer=True))
    return Lesson("Misolni hisoblaymiz", "hisoblash", _num(val), beats)


def solve(text: str) -> Lesson | None:
    """Masaladan SymPy yecha oladigan qismni topadi; topa olmasa — None (dars modelga qoladi)."""
    eq = find_equation(text)
    if eq:
        lhs, rhs, v, raw = eq
        try:
            les = solve_linear(lhs, rhs, v) or solve_quadratic(lhs, rhs, v)
            if les and les.topic == "tenglamalar" and les.title == "Tenglamani yechamiz" or (les and "tenglamani yechamiz" in les.title):
                pretty = re.sub(r"\s+", " ", raw.replace("*", "·")).strip()
                les.title = f"{pretty} tenglamani yechamiz" if len(pretty) <= 24 else "Tenglamani yechamiz"
            return les
        except (sp.PolynomialError, ValueError, TypeError, ZeroDivisionError):
            return None
    found = find_expression(text)
    # matnli masala (foiz, so'm, ...) — modelga; qisqa "1/2 + 1/3 ni qo'sh" — shu yerda
    if found is not None and "%" not in text and len(text.split()) <= 7:
        return solve_expression(*found)
    return None


_NUM_EQ = re.compile(r"^[0-9\s+\-*/^().,{}\\a-z]*$")


def check_equalities(tex: str) -> bool:
    """Model yozgan sonli tenglik to'g'rimi (masalan, "40000 : 4 = 10000"). Harf bo'lsa — tekshirmaymiz (True)."""
    s = tex.replace(r"\cdot", "*").replace(r"\times", "*").replace(r"\div", "/").replace(r"\,", "").replace(r"\ ", "")
    s = re.sub(r"\\frac\{([^{}]+)\}\{([^{}]+)\}", r"((\1)/(\2))", s)
    s = s.replace(r"\text{%}", "%").replace(r"\%", "%")
    s = re.sub(r"\\text\{[^}]*\}", "", s).replace("%", "/100").replace("{", "(").replace("}", ")")
    s = normalize(s)
    if "\\" in s or re.search(r"[a-z]", s, re.I):
        return True
    parts = [p for p in s.split("=") if p.strip()]
    if len(parts) < 2:
        return True
    try:
        vals = [sp.nsimplify(parse_expr(p, transformations=_TR)) for p in parts]
    except Exception:  # noqa: BLE001
        return True
    return all(sp.simplify(vals[0] - v) == 0 for v in vals[1:])
