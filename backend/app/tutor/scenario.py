"""Dars ssenariysi sxemasi (Pydantic) — web/src/features/tutor/scenario.ts bilan bir xil.

Doska 24 × 16 katak. Har qadam: `say` (ovoz/subtitr matni) + `actions` (doskadagi primitivlar).
"""

from __future__ import annotations

import re
from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field

BOARD_W, BOARD_H = 24, 16
MAX_SAY_WORDS = 30

Pt = tuple[float, float]
Color = Literal["chalk", "fire", "ember", "gold", "sky", "mint"]
Size = Literal["s", "m", "l", "xl"]
Mood = Literal["idle", "thinking", "pointing", "wow", "happy"]


class _A(BaseModel):
    model_config = ConfigDict(extra="forbid")
    onWord: int | None = Field(default=None, ge=0)


class WriteText(_A):
    do: Literal["write_text"]
    id: str
    text: str
    at: Pt
    size: Size | None = None
    color: Color | None = None


class WriteMath(_A):
    do: Literal["write_math"]
    id: str
    tex: str
    at: Pt
    size: Size | None = None
    color: Color | None = None


class Transform(_A):
    do: Literal["transform"]
    id: str
    tex: str
    at: Pt | None = None
    size: Size | None = None
    from_: str = Field(alias="from")
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class _Target(_A):
    target: str
    part: str | None = None


class Highlight(_Target):
    do: Literal["highlight"]
    color: Color | None = None


class Underline(_Target):
    do: Literal["underline"]
    color: Color | None = None


class CrossOut(_Target):
    do: Literal["cross_out"]


class Box(_A):
    do: Literal["box"]
    target: str
    color: Color | None = None


class Arrow(_A):
    do: Literal["arrow"]
    id: str
    from_: Pt = Field(alias="from")
    to: Pt
    label: str | None = None
    curve: float | None = Field(default=None, ge=-1, le=1)
    color: Color | None = None
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class Line(_A):
    do: Literal["line"]
    id: str
    from_: Pt = Field(alias="from")
    to: Pt
    dashed: bool | None = None
    color: Color | None = None
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class Point(_A):
    do: Literal["point"]
    id: str
    at: Pt
    label: str | None = None
    color: Color | None = None


class Note(_A):
    do: Literal["note"]
    id: str
    at: Pt
    title: str | None = None
    text: str | None = None
    tex: str | None = None


class Mascot(_A):
    do: Literal["mascot"]
    to: Pt
    mood: Mood | None = None
    look: Pt | None = None


class Focus(_A):
    do: Literal["focus"]
    target: str | None = None
    at: Pt | None = None
    r: float | None = Field(default=None, gt=0)


class Erase(_A):
    do: Literal["erase"]
    targets: list[str]


class Clear(_A):
    do: Literal["clear"]


Action = Annotated[
    Union[WriteText, WriteMath, Transform, Highlight, Underline, CrossOut, Box, Arrow, Line, Point, Note, Mascot, Focus, Erase, Clear],
    Field(discriminator="do"),
]


class Step(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    say: str
    actions: list[Action]


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: Literal[1] = 1
    title: str
    topic: str
    grade: int | None = Field(default=None, ge=1, le=11)
    answer: str | None = None
    steps: list[Step] = Field(min_length=1)

    def dump(self) -> dict:
        return self.model_dump(by_alias=True, exclude_none=True)


def words(say: str) -> list[str]:
    return say.split()


_FOREIGN = re.compile(r"[\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0600-\u06FF]")


def validate(sc: Scenario) -> list[str]:
    """Pleyer uchun qattiq tekshiruv. Bo'sh ro'yxat — ssenariy yaroqli."""
    errs: list[str] = []
    ids: set[str] = set()

    def inside(p, where):
        if p is not None and not (0 <= p[0] <= BOARD_W and 0 <= p[1] <= BOARD_H):
            errs.append(f"{where}: koordinata doskadan tashqarida {p}")

    if not 1 <= len(sc.steps) <= 12:
        errs.append(f"qadamlar soni {len(sc.steps)} (1–12 bo'lishi kerak)")
    for si, st in enumerate(sc.steps):
        n = len(words(st.say))
        if n == 0:
            errs.append(f"{st.id}: say bo'sh")
        if n > MAX_SAY_WORDS:
            errs.append(f"{st.id}: say juda uzun ({n} so'z)")
        if _FOREIGN.search(st.say):
            errs.append(f"{st.id}: say o'zbek lotin yozuvida emas")
        for ai, a in enumerate(st.actions):
            where = f"{st.id}.{ai} {a.do}"
            if a.onWord is not None and a.onWord >= max(n, 1):
                errs.append(f"{where}: onWord {a.onWord} ≥ so'zlar soni {n}")
            tgt = getattr(a, "target", None)
            if tgt and tgt not in ids:
                errs.append(f'{where}: "{tgt}" hali chizilmagan')
            if isinstance(a, Transform) and a.from_ not in ids:
                errs.append(f'{where}: "{a.from_}" hali chizilmagan')
            if isinstance(a, Erase):
                errs += [f'{where}: "{t}" hali chizilmagan' for t in a.targets if t not in ids]
            for k in ("at", "from_", "to", "look"):
                v = getattr(a, k, None)
                if isinstance(v, tuple):
                    inside(v, where)
            aid = getattr(a, "id", None)
            if aid:
                if aid in ids and not isinstance(a, Transform):
                    errs.append(f'{where}: id "{aid}" takrorlandi')
                ids.add(aid)
        if si == len(sc.steps) - 1 and not any(isinstance(a, Box) for a in st.actions):
            errs.append(f"{st.id}: oxirgi qadam javobni ramkaga olishi kerak")
    return errs
