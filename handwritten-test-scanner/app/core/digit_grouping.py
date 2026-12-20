"""Raqamlarni songa yig'ish: harf yonidagi oxirgi raqamdan chapga qarab (1-3 raqam).

Qoidalar (masofalar H birligida, sahifadagi qo'lyozma o'lchamiga moslashadi):
  * qo'shni raqam chapda, bir qatorda (balandlik bo'yicha ustma-ust), bo'shliq kichik;
  * bo'shliq chegarasi shu juftning raqam-harf bo'shlig'iga moslashadi ("1 0 d" kabi tekis yozuv uchun);
  * boshqa juftning harfi bo'lgan belgi raqamga qo'shilmaydi;
  * son qiymati 1..100 bo'lmasa, u yaroqsiz deb belgilanadi (to'g'rilab yuborilmaydi).
"""

from __future__ import annotations

from dataclasses import dataclass

from app.config import MAX_QUESTION, SETTINGS, AssociationConfig
from app.core.glyph import Glyph


@dataclass
class NumberGroup:
    glyph_ids: list[int]  # chapdan o'ngga
    text: str  # o'qilgan raqamlar ("10", "05", "101")
    value: int | None  # 1..100 bo'lsa son, aks holda None
    digit_scores: list[float]
    problem: str | None  # "zero" | "leading_zero" | "too_large" | "too_many_digits" | None

    @property
    def score(self) -> float:
        return min(self.digit_scores) if self.digit_scores else 0.0


def v_overlap(a: Glyph, b: Glyph) -> float:
    ov = min(a.y1, b.y1) - max(a.y0, b.y0)
    return max(0.0, ov) / max(1.0, min(a.h, b.h))


def parse_number(text: str) -> tuple[int | None, str | None]:
    if not text:
        return None, "empty"
    if len(text) > 3:
        return None, "too_many_digits"
    if text[0] == "0":
        return None, ("zero" if set(text) == {"0"} else "leading_zero")
    v = int(text)
    if v > MAX_QUESTION:
        return None, "too_large"
    return v, None


def grow_number(end: Glyph, glyphs: dict[int, Glyph], blocked: set[int], H: float, pair_gap: float,
                cfg: AssociationConfig = SETTINGS.association) -> NumberGroup:
    """`end` - harfga eng yaqin raqam. Chapga qarab yana raqamlar qo'shiladi."""
    limit = min(cfg.digit_gap_max, max(cfg.digit_gap, 1.15 * pair_gap / H)) * H
    chain = [end]
    cur = end
    while len(chain) < cfg.max_digits + 1:  # +1: 4 raqam ham ko'rinsin (keyin yaroqsiz deb belgilanadi)
        best, best_gap = None, None
        for g in glyphs.values():
            if g.id in blocked or g.separator or any(g.id == c.id for c in chain):
                continue
            gap = cur.x0 - g.x1
            if gap < -0.3 * H or gap > limit or g.cx >= cur.cx:
                continue
            if v_overlap(g, cur) < 0.5 or abs(g.y1 - cur.y1) > 0.6 * H:
                continue
            if g.p_digit < 0.1:
                continue
            if best is None or gap < best_gap:
                best, best_gap = g, gap
        if best is None:
            break
        chain.append(best)
        cur = best
    chain.reverse()
    digits = [g.best_digit() for g in chain]
    text = "".join(d for d, _ in digits)
    value, problem = parse_number(text)
    return NumberGroup([g.id for g in chain], text, value, [s for _, s in digits], problem)


def number_alternatives(group: NumberGroup, glyphs: dict[int, Glyph], k: int = 3) -> list[str]:
    """Yaroqsiz yoki noaniq son uchun boshqa o'qish variantlari (faqat taklif, avtomatik qo'llanmaydi)."""
    options: list[tuple[float, str]] = []
    alts = [glyphs[i].digit_alternatives(3) for i in group.glyph_ids]

    def rec(i: int, text: str, score: float) -> None:
        if i == len(alts):
            v, prob = parse_number(text)
            if prob is None and text != group.text:
                options.append((score, text))
            return
        for d, s in alts[i]:
            rec(i + 1, text + d, score * s)

    rec(0, "", 1.0)
    options.sort(reverse=True)
    return [t for _, t in options[:k]]
