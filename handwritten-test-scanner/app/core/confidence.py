"""Ishonch ballari: raqam, harf, juftlash va segmentatsiya alohida; umumiy ball = eng kichigi.

Bu ballar kalibrlangan ehtimollik EMAS: ular tanuvchi chiqishidan va geometriyadan olingan nisbiy
ko'rsatkichlar. Chegaralar (config.ReviewConfig) o'lchov natijalari bo'yicha tanlangan.
"""

from __future__ import annotations

import math

from app.core.glyph import Glyph
from app.core.spatial_association import Association


def number_score(a: Association, glyphs: dict[int, Glyph]) -> float:
    if not a.group.glyph_ids:
        return 0.0
    vals = []
    for i in a.group.glyph_ids:
        g = glyphs[i]
        _, s = g.best_digit()
        vals.append(s * (0.75 + 0.25 * min(1.0, g.p_digit / 0.3)))
    return round(min(vals), 4)


def letter_score(a: Association, glyphs: dict[int, Glyph]) -> float:
    g = glyphs[a.letter_id]
    _, s = g.best_letter()
    # harf o'rnidagi belgi raqamga o'xshasa (masalan "a" va "9"), kontekst hal qiladi, lekin ball biroz pasayadi
    return round(s * (0.75 + 0.25 * min(1.0, g.p_letter / 0.3)), 4)


def association_score(a: Association) -> float:
    """Juftlash ishonchi: (1) eng yaqin raqobatchi variantdan qanchalik arzon, (2) geometriya qanchalik odatiy."""
    margin = 1.0 if a.alternative_cost is None else 1 - math.exp(-max(0.0, a.alternative_cost - a.cost) / 0.5)
    geometry = math.exp(-max(0.0, a.spatial_cost - 1.0))
    return round(margin * geometry, 4)


def segmentation_score(a: Association, glyphs: dict[int, Glyph], H: float) -> float:
    s = 1.0
    for i in [*a.group.glyph_ids, a.letter_id]:
        g = glyphs[i]
        if g.split:
            s = min(s, 0.75)
        if g.merged > 2:
            s = min(s, 0.8)
        if g.overwritten:
            s = min(s, 0.4)
        if not 0.35 * H <= g.h <= 1.9 * H:
            s = min(s, 0.6)
    return s


def overall(*scores: float) -> float:
    return round(min(scores), 4)
