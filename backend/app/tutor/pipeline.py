"""Masaladan tayyor ssenariygacha: o'qish → yechish (SymPy) → reja (model, kerak bo'lsa) → joylash → tekshirish."""

from __future__ import annotations

import logging
from typing import Callable

from . import ai, layout, solver
from .scenario import Scenario, validate

log = logging.getLogger("tutor")


class LessonError(ValueError):
    """O'quvchiga ko'rsatiladigan tushunarli xato."""


def make_lesson(text: str, image: bytes | None, *, context: str | None = None, grade: int | None = None,
                stage: Callable[[str, dict], None] = lambda s, extra: None) -> tuple[str, Scenario]:
    problem = (text or "").strip()
    if image is not None:
        stage("reading", {})
        read = ai.read_problem(image)
        if not read and not problem:
            raise LessonError("Rasmda masala topilmadi. Rasmni aniqroq oling yoki masalani yozib yuboring.")
        problem = f"{problem}\n{read}".strip() if problem and read else (read or problem)
    if not problem:
        raise LessonError("Masala bo'sh")
    stage("solving", {"problem_text": problem})

    lesson = None if context else solver.solve(problem)
    stage("drawing", {"problem_text": problem})
    if lesson is None:
        try:
            lesson = ai.write_plan(problem, context=context)
        except ValueError as e:
            fallback = solver.solve(problem)
            if fallback is None:
                raise LessonError("Uchqun bu masalani tushuntira olmadi. Shartni boshqacharoq yozib ko'ring.") from e
            log.info("tutor: model xato qildi, SymPy shabloni ishlatildi")
            lesson = fallback
    sc = layout.build(lesson, grade)
    errs = validate(sc)
    if errs:
        log.warning("tutor: ssenariy xatolari: %s", errs[:5])
        raise LessonError("Dars chizmasi yaroqsiz chiqdi. Qayta urinib ko'ring.")
    return problem, sc
