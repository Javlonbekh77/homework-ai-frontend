"""To'liq tanish jarayoni: rasm -> sifat -> tayyorlash -> (har bir siyoh varianti uchun) segmentatsiya,
tanish, juftlash, tekshiruv -> eng yaxshi variant -> natija (asl rasm koordinatalarida).

Kalit (to'g'ri javoblar) bu yerda ishlatilmaydi: tanish va baholash alohida.
"""

from __future__ import annotations

import logging
import time
import uuid
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from app.config import REVIEW_BY_MODE, SETTINGS
from app.core import image_quality, recognition, visualization
from app.core.glyph import Glyph
from app.core.normalization import prepare_char
from app.core.preprocessing import Prepared, preprocess
from app.core.segmentation import Component, segment, stroke_halfwidth
from app.core.semantic_validation import Validation, validate
from app.core.spatial_association import associate
from app.utils.debug import NULL, DebugSink

log = logging.getLogger("hts.recognize")

# strict_algorithm o'xshashlik ballarini taqsimotga o'girish harorati (EMNIST test qismida tanlangan)
STRICT_TEMPERATURE = 25.0


@dataclass
class Variant:
    index: int
    glyphs: list[Glyph]
    H: float
    validation: Validation
    seg_quality: float
    score: float
    components: list[Component]


def paren_score(c: Component, H: float) -> float:
    """")" ga o'xshashlik: ingichka, baland, bitta chiziq va o'rtasi chetlariga nisbatan aniq bukilgan."""
    if c.h < 0.5 * H or c.w > 0.35 * c.h:
        return 0.0
    m = c.mask > 0
    third = max(1, c.h // 3)
    mid = m[third : 2 * third]
    # o'rta qatorlarda bitta chiziq bo'lishi kerak ("0" da ikkita bo'ladi)
    runs = [int(np.count_nonzero(np.diff(np.r_[0, row.astype(np.int8), 0]) == 1)) for row in mid if row.any()]
    if not runs or np.median(runs) > 1:
        return 0.0

    def cx(rows: np.ndarray) -> float | None:
        ys, xs = np.nonzero(rows)
        return float(xs.mean()) if len(xs) else None

    top, midx, bot = cx(m[:third]), cx(mid), cx(m[2 * third :])
    if None in (top, midx, bot):
        return 0.0
    # ")" : o'rtasi o'ngga, uchlari chapga; "(" aksincha. Ikkalasi ham ajratuvchi
    # ikkala uchi ham o'rtasidan bir tomonda va sezilarli uzoqda bo'lishi kerak (tepasi qayrilgan "1" bunday emas)
    # qiyshiq yozilgan "1" da uchlari qarama-qarshi tomonda bo'ladi, shuning uchun u bu yerdan o'tmaydi
    if (midx - top) * (midx - bot) <= 0 or min(abs(midx - top), abs(midx - bot)) / c.h < 0.03:
        return 0.0
    bend = abs(midx - (top + bot) / 2) / c.h
    return float(np.clip((bend - 0.03) / 0.04, 0, 1))


def make_glyphs(comps: list[Component], H: float, mode: str) -> list[Glyph]:
    chars = [prepare_char(c.mask) for c in comps]
    aspects = [c.h / max(1, c.w) for c in comps]
    classes, scores = recognition.class_scores(chars, aspects, mode)
    widths = [stroke_halfwidth(c) for c in comps]
    pen = float(np.median(widths)) if widths else 0.0
    glyphs = []
    for c, sc, hw in zip(comps, scores, widths):
        if mode == "strict_algorithm":
            z = STRICT_TEMPERATURE * (sc - sc.max())
            p = np.exp(z) / np.exp(z).sum()
        else:
            p = sc / max(float(sc.sum()), 1e-9)
        dot = max(c.w, c.h) < 0.3 * H
        dash = c.h < 0.25 * H and c.w >= 2 * c.h and c.w < 1.0 * H
        small = dot or dash  # nuqta, chiziqcha
        par = paren_score(c, H)
        fill = c.area / max(1, c.w * c.h)
        g = Glyph(c.id, c.x, c.y, c.x + c.w, c.y + c.h, p.astype(np.float32), separator=small or par > 0.5,
                  paren=par, split=c.split, merged=c.merged_from, overwritten=bool(fill > 0.5 and c.h >= 0.5 * H and pen > 0 and hw > 1.7 * pen),
                  raw_scores=[(cand.character, cand.score) for cand in recognition.candidates(classes, sc)])
        glyphs.append(g)
    return glyphs


def run_variant(prep: Prepared, k: int, mode: str, expected: int | None) -> Variant | None:
    seg = segment(prep.masks[k])
    if not seg.components:
        return None
    glyphs = make_glyphs(seg.components, seg.char_height, mode)
    assocs, unmatched = associate(glyphs, seg.char_height)
    v = validate(assocs, unmatched, glyphs, seg.char_height, expected, REVIEW_BY_MODE[mode])
    good = sum(p.overall_score for p in v.answers if p.status == "accepted")
    review = sum(0.5 * p.overall_score for p in v.answers if p.status in ("needs_review", "duplicate"))
    bad = sum(1 for p in v.answers if p.status in ("unreadable", "out_of_range"))
    orphans = sum(1 for u in v.unmatched if u.kind != "unknown")
    score = good + review - 0.5 * bad - 0.3 * orphans + 0.5 * seg.quality
    return Variant(k, glyphs, seg.char_height, v, seg.quality, score, seg.components)


def recognize(img: np.ndarray, mode: str | None = None, expected: int | None = None, debug_dir: Path | None = None,
              scan_id: str | None = None) -> dict:
    t0 = time.perf_counter()
    mode = mode or SETTINGS.default_mode
    if expected is not None and not 1 <= expected <= 100:
        raise ValueError("Savollar soni 1 dan 100 gacha bo'lishi kerak")
    dbg = DebugSink(debug_dir) if debug_dir else NULL
    quality = image_quality.assess(img)
    prep = preprocess(img, debug=dbg)
    variants = [v for k in range(len(prep.masks)) if (v := run_variant(prep, k, mode, expected))]
    if not variants:
        best = None
    else:
        best = max(variants, key=lambda v: v.score)
    T = prep.transform
    if best and dbg.enabled:
        dbg.save("06_components", visualization.components(prep.corrected, best.glyphs))
        dbg.save("07_character_groups", visualization.groups(prep.corrected, best.validation))
        dbg.save("08_associations", visualization.associations(prep.corrected, best.validation, best.glyphs))
    annotated = visualization.final(prep.original, best.validation, T) if best else prep.original.copy()
    dbg.save("09_final_annotated", annotated)

    def xywh(box):
        x0, y0, x1, y1 = T.box_to_original(box)
        return [round(x0), round(y0), round(x1 - x0), round(y1 - y0)]

    answers = []
    if best:
        for p in best.validation.answers:
            d = p.to_dict()
            d["bounding_box"] = xywh(p.box)
            d["number_bounding_box"] = xywh(p.number_box)
            d["letter_bounding_box"] = xywh(p.letter_box)
            for k in ("box", "number_box", "letter_box"):
                d.pop(k)
            answers.append(d)
    v = best.validation if best else None
    result = {
        "scan_id": scan_id or uuid.uuid4().hex[:12],
        "recognition_mode": mode,
        "expected_questions": expected,
        "image": {"width": int(img.shape[1]), "height": int(img.shape[0])},
        "quality": quality.to_dict(),
        "preprocessing": {"page_found": prep.page_found, "rotation_deg": prep.rotation_deg, "notes": prep.notes,
                          "grid_cell_px": round(prep.grid.cell_px, 1) if prep.grid.cell_px else None,
                          "variant": best.index if best else None, "variants_tried": len(prep.masks),
                          "char_height_px": round(best.H / T.H[0, 0], 1) if best else None},
        "recognized_count": sum(1 for a in answers if a["question"] is not None),
        "accepted_count": sum(1 for a in answers if a["status"] == "accepted"),
        "review_count": sum(1 for a in answers if a["status"] in ("needs_review", "duplicate", "unreadable", "out_of_range")),
        "missing_questions": v.missing if v else (list(range(1, expected + 1)) if expected else []),
        "duplicates": [{"question": q, "pair_ids": ids} for q, ids in (v.duplicates.items() if v else [])],
        "answers": answers,
        "unmatched_components": [{"kind": u.kind, "bounding_box": xywh(u.box), "candidates": [list(c) for c in u.candidates]}
                                 for u in (v.unmatched if v else [])],
        "layout": v.layout.summary if v else None,
        "processing_time_ms": round((time.perf_counter() - t0) * 1000),
    }
    log.info("recognize: %d juft, %d qabul, %d ms", len(answers), result["accepted_count"], result["processing_time_ms"])
    result["_annotated"] = annotated  # API uni saqlaydi va JSON'dan olib tashlaydi
    # belgi kesmalari (qo'lda belgilash va datasetni kengaytirish uchun); JSON'ga kirmaydi
    result["_glyph_masks"] = {c.id: c.mask for c in best.components} if best else {}
    return result


def crop(img: np.ndarray, xywh: list[int], pad: float = 0.25) -> np.ndarray:
    x, y, w, h = xywh
    p = int(max(w, h) * pad)
    return img[max(0, y - p) : y + h + p, max(0, x - p) : x + w + p].copy()


def encode_jpeg(img: np.ndarray, quality: int = 88) -> bytes:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buf.tobytes() if ok else b""
