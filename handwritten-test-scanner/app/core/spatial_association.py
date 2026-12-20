"""Raqam va harfni juftlash: butun sahifa bo'yicha minimal narxli moslashtirish (Hungarian).

Graf: har bir "harf nomzodi" (L) va "sonning oxirgi raqami nomzodi" (E) orasida, agar E harfning chap
tomonida, bir qatorda va yaqin bo'lsa, qirra bor. Qirra narxi:
    bo'shliq + tayanch chiziq farqi + o'lcham nomuvofiqligi                (joylashuv)
  + w_role * (-log P(L harf) - log P(E raqam))                             (tanish konteksti)
  + qavsga o'xshash E uchun jarima.
Har bir harf uchun "juftsiz qolish" varianti ham bor (unmatched_cost), shuning uchun hech narsa majburan
juftlanmaydi. Moslashtirish scipy.optimize.linear_sum_assignment bilan; bitta belgi bir vaqtda ham harf,
ham raqam bo'lib qolsa, arzonrog'i olinadi va qolganlari uchun masala qayta yechiladi.
Ikkita juftlash narxi juda yaqin bo'lsa, juftlik "noaniq" deb belgilanadi.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from scipy.optimize import linear_sum_assignment

from app.config import SETTINGS, AssociationConfig
from app.core.digit_grouping import NumberGroup, grow_number, v_overlap
from app.core.glyph import Glyph

INF = 1e6


@dataclass
class Association:
    letter_id: int
    end_id: int
    group: NumberGroup
    separators: list[int]
    cost: float
    spatial_cost: float
    gap: float  # px
    alternative_cost: float | None = None  # eng yaqin raqobatchi juftlash narxi
    notes: list[str] = field(default_factory=list)

    @property
    def glyph_ids(self) -> list[int]:
        return [*self.group.glyph_ids, *self.separators, self.letter_id]

    @property
    def ambiguous(self) -> bool:
        return self.alternative_cost is not None and self.alternative_cost - self.cost < SETTINGS.association.ambiguity_margin


def _between(E: Glyph, L: Glyph, glyphs: list[Glyph]) -> tuple[bool, list[int]]:
    """E va L orasida boshqa belgi bormi? Ajratuvchilar (nuqta, chiziqcha, qavs) to'sqinlik qilmaydi."""
    seps = []
    for g in glyphs:
        if g.id in (E.id, L.id):
            continue
        if not (E.cx < g.cx < L.cx):
            continue
        if v_overlap(g, L) < 0.2 and v_overlap(g, E) < 0.2 and not (min(E.y0, L.y0) <= g.cy <= max(E.y1, L.y1)):
            continue
        if g.separator:
            seps.append(g.id)
            continue
        return True, []
    return False, seps


def edge_cost(E: Glyph, L: Glyph, glyphs: list[Glyph], H: float, cfg: AssociationConfig) -> tuple[float, float, float, list[int]] | None:
    """(narx, joylashuv narxi, bo'shliq px, ajratuvchilar) yoki None (qirra yo'q)."""
    if E.id == L.id or L.cx <= E.cx:
        return None
    gap = L.x0 - E.x1
    if gap < cfg.min_gap * H or gap > cfg.max_gap * H:
        return None
    if v_overlap(E, L) < cfg.min_v_overlap:
        return None
    baseline = min(abs(L.y1 - E.y1), abs(L.cy - E.cy)) / H
    if baseline > cfg.max_baseline_diff:
        return None
    blocked, seps = _between(E, L, glyphs)
    if blocked:
        return None
    r = L.h / max(1.0, E.h)
    size_pen = 0.0 if 0.35 <= r <= 3.0 else 1.0
    spatial = cfg.w_gap * max(gap, 0.0) / H + cfg.w_baseline * baseline + size_pen
    role = cfg.w_role * (min(-math.log(max(L.p_letter, 1e-6)), cfg.role_cap) + min(-math.log(max(E.p_digit, 1e-6)), cfg.role_cap))
    followed = _followed(L, glyphs, H, cfg)
    if followed and L.p_letter < 0.3:
        return None  # so'z o'rtasidagi raqamga o'xshash belgi harf bo'la olmaydi ("101a" dagi "0")
    follow = cfg.follow_penalty if followed else 0.0
    return spatial + role + follow + 2.0 * E.paren, spatial, gap, seps


def _followed(L: Glyph, glyphs: list[Glyph], H: float, cfg: AssociationConfig) -> bool:
    """L dan keyin (o'ngda) bir qatorda juda yaqin belgi bormi? Unda L so'zning oxiri emas, demak harf emas."""
    for g in glyphs:
        if g.id == L.id or g.separator or g.cx <= L.cx:
            continue
        gap = g.x0 - L.x1
        if -0.3 * H <= gap <= cfg.digit_gap * H and v_overlap(g, L) >= 0.5:
            return True
    return False


def _solve(letters: list[Glyph], ends: list[Glyph], glyphs: list[Glyph], H: float, cfg: AssociationConfig):
    n, m = len(letters), len(ends)
    if n == 0 or m == 0:
        return []
    M = np.full((n, m + n), INF)
    info: dict[tuple[int, int], tuple] = {}
    for i, L in enumerate(letters):
        M[i, m + i] = cfg.unmatched_cost
        for j, E in enumerate(ends):
            e = edge_cost(E, L, glyphs, H, cfg)
            if e is not None:
                M[i, j] = e[0]
                info[(i, j)] = e
    rows, cols = linear_sum_assignment(M)
    out = []
    for i, j in zip(rows, cols):
        if j < m and M[i, j] < cfg.unmatched_cost:
            out.append((M[i, j], letters[i], ends[j], info[(i, j)]))
    return out


def associate(glyphs: list[Glyph], H: float, cfg: AssociationConfig = SETTINGS.association) -> tuple[list[Association], list[int]]:
    """Qaytadi: (juftliklar, juftlanmagan belgilar id'lari)."""
    by_id = {g.id: g for g in glyphs}
    real = [g for g in glyphs if not g.separator or g.paren > 0]
    used: set[int] = set()
    pairs: list[Association] = []
    for _ in range(10):
        letters = [g for g in real if g.id not in used and not g.separator and g.h >= 0.35 * H]
        ends = [g for g in real if g.id not in used]
        proposals = sorted(_solve(letters, ends, glyphs, H, cfg), key=lambda t: t[0])
        if not proposals:
            break
        proposed_letters = {L.id for _, L, _, _ in proposals}
        accepted = 0
        for cost, L, E, (c, spatial, gap, seps) in proposals:
            if L.id in used or E.id in used:
                continue
            blocked = used | (proposed_letters - {L.id}) | {L.id}
            group = grow_number(E, by_id, blocked, H, max(gap, 0.0), cfg)
            if any(i in used for i in group.glyph_ids):
                continue
            a = Association(L.id, E.id, group, seps, round(float(cost), 4), round(float(spatial), 4), float(gap))
            if E.paren > 0.5:
                a.notes.append("raqamdan keyin qavsga o'xshash belgi bor")
            pairs.append(a)
            used.update(a.glyph_ids)
            accepted += 1
        if accepted == 0:
            break

    # noaniqlik: shu harf yoki shu son uchun bo'sh qolgan belgilar bilan eng arzon raqobatchi
    free = [g for g in real if g.id not in used]
    for a in pairs:
        L, E = by_id[a.letter_id], by_id[a.end_id]
        alts = []
        for g in free:
            e = edge_cost(g, L, glyphs, H, cfg)
            if e:
                alts.append(e[0])
            if g.h >= 0.35 * H:
                e = edge_cost(E, g, glyphs, H, cfg)
                if e:
                    alts.append(e[0])
        if alts:
            a.alternative_cost = round(float(min(alts)), 4)
    unmatched = [g.id for g in glyphs if g.id not in used and not g.separator]
    return pairs, unmatched
