"""Qadamlarni (Beat) doskaga joylashtirish: model koordinata yozmaydi — hammasini shu yer hisoblaydi.

Doska 24 × 16 katak:
  * sarlavha — chap yuqorida (1.2, 1.4);
  * formulalar ustuni — x=3.4 dan, har qator 2.6 katak pastda; joy tugasa doska tozalanadi;
  * eslatmalar (qoida, formula) — o'ng ustunda;
  * Uchqun har yangi qator yoniga uchadi, javobda quvonadi.
"""

from __future__ import annotations

from .scenario import Scenario, words
from .solver import Beat, Lesson

COL_X = 3.4
MASCOT_X = 1.5
TOP = 4.0
ROW = 2.6
MIN_ROW = 2.05
BOTTOM = 14.4
NOTE_X = 16.2
NOTE_Y = [3.8, 8.6]


def _on(n_words: int, want: int) -> int:
    return max(0, min(want, n_words - 1))


def _size(tex: str, answer: bool, narrow: bool) -> str:
    n = len(tex.replace("\\frac", "").replace("\\cdot", "*").replace("\\left", "").replace("\\right", ""))
    if answer:
        return "xl" if n <= 14 else "l"
    if n > (20 if narrow else 30):
        return "m"
    return "l"


def build(lesson: Lesson, grade: int | None = None) -> Scenario:
    has_notes = any(b.note_title or b.note_text or b.note_tex for b in lesson.beats)
    # qatorlar soni oldindan: sig'sa — oraliqni qisqartiramiz (doskani tozalashdan ko'ra butun yechim ko'rinib tursa yaxshi)
    rows = sum(1 for b in lesson.beats if b.math and not b.morph)
    row = ROW if rows <= 1 else max(MIN_ROW, min(ROW, (BOTTOM - TOP) / (rows - 1)))
    steps = []
    y = TOP
    line = 0
    last_id: str | None = None
    notes = 0
    for i, b in enumerate(lesson.beats):
        acts: list[dict] = []
        n = len(words(b.say))
        if i == 0:
            acts.append({"do": "write_text", "id": "title", "text": lesson.title[:48], "at": [1.2, 1.4], "color": "sky"})
        if b.math:
            if b.morph and last_id:
                new_id = f"m{line}b{i}"
                acts.append({"do": "focus", "target": last_id})
                acts.append({"do": "transform", "from": last_id, "id": new_id, "tex": b.math, "onWord": _on(n, 1)})
                acts.append({"do": "mascot", "to": [MASCOT_X, y - row], "mood": "wow", "onWord": _on(n, 3)})
                last_id = new_id
            else:
                if y > BOTTOM + 0.01:  # joy tugadi: doskani tozalab, yuqoridan davom etamiz
                    acts.append({"do": "clear"})
                    y = 2.6
                    notes = 0
                line += 1
                mid = f"m{line}"
                if b.answer:
                    mid = "ans"
                acts.append({"do": "mascot", "to": [MASCOT_X, y], "mood": "happy" if b.answer else ("thinking" if i == 0 else "pointing"), "onWord": _on(n, 0 if i else 4)})
                acts.append({
                    "do": "write_math", "id": mid, "tex": b.math, "at": [COL_X, y],
                    "size": _size(b.math, b.answer, has_notes),
                    **({"color": "mint"} if b.check else {}),
                    "onWord": _on(n, 2),
                })
                if b.answer:
                    acts.append({"do": "box", "target": mid, "color": "gold", "onWord": _on(n, n - 1)})
                last_id = mid
                y += row
        if b.note_title or b.note_text or b.note_tex:
            if notes < len(NOTE_Y):
                note = {"do": "note", "id": f"note{i}", "at": [NOTE_X, NOTE_Y[notes]], "onWord": _on(n, 4)}
                if b.note_title:
                    note["title"] = b.note_title[:28]
                if b.note_text:
                    note["text"] = b.note_text[:90]
                if b.note_tex:
                    note["tex"] = b.note_tex
                acts.append(note)
                notes += 1
        if not b.math and not acts:
            acts.append({"do": "mascot", "to": [MASCOT_X + 2, max(TOP, y - row)], "mood": "idle"})
        steps.append({"id": f"s{i + 1}", "say": b.say, "actions": acts})
    # oxirgi qadamda javob ramkada bo'lishi shart: model "answer" belgilamagan bo'lsa — oxirgi qatorni ramkalaymiz
    if last_id and not any(a["do"] == "box" for a in steps[-1]["actions"]):
        steps[-1]["actions"].append({"do": "box", "target": last_id, "color": "gold", "onWord": _on(len(words(steps[-1]["say"])), 2)})
        steps[-1]["actions"].append({"do": "mascot", "to": [MASCOT_X, max(TOP, y - row)], "mood": "happy"})
    return Scenario.model_validate({
        "version": 1, "title": lesson.title[:80], "topic": lesson.topic[:40] or "matematika",
        **({"grade": grade} if grade else {}), "answer": lesson.answer[:80] or None, "steps": steps,
    })
