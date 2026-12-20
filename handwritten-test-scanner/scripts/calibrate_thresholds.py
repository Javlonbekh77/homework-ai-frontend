"""Ko'rib chiqish chegaralarini o'lchov asosida tanlash.

    python -m scripts.calibrate_thresholds [--pages 40] [--target 99.5] [--mode classical_ml]

Kalibrlash sahifalari benchmark sahifalaridan boshqa urug'lar (seed) bilan yaratiladi. Mavjud bo'lsa,
haqiqiy suratlar ham qo'shiladi. Maqsad: avtomatik qabul qilinganlar aniqligi >= target, qamrov eng katta.
Natija tavsiya sifatida chiqadi; config.ReviewConfig'ga qo'lda yoziladi.
"""

from __future__ import annotations

import argparse
import itertools

import numpy as np

from app.services.evaluation import TruthPair, _inside
from app.services.recognition_service import recognize
from app.utils.synthetic import make_page

CASES = [(10, "A", {}), (20, "B", {}), (11, "C", {}), (12, "D", {}), (50, "E", {}), (20, "R", {}),
         (15, "B", {"rotate": 5, "perspective": 0.02}), (10, "A", {"separators": True}), (10, "C", {"upper": 1.0}),
         (10, "B", {"ink": "black", "paper": "lined"})]


def collect(pages: int, mode: str, seed0: int):
    rows = []
    for k in range(pages):
        n, lay, kw = CASES[k % len(CASES)]
        pg = make_page(n, lay, seed=seed0 + k, **kw)
        r = recognize(pg.image, mode, expected=n)
        truth = [TruthPair(t.question, t.answer, t.number_center, t.letter_center) for t in pg.truth]
        for a in r["answers"]:
            if a["status"] in ("duplicate", "out_of_range"):
                continue
            ok = False
            for t in truth:
                if _inside(t.letter_center, a["letter_bounding_box"], 0.25 * a["letter_bounding_box"][3]):
                    ok = (a["question"] == t.question and a["answer"] == t.answer
                          and _inside(t.number_center, a["number_bounding_box"], 0.35 * a["number_bounding_box"][3]))
                    break
            hard_note = any(not n.startswith("ustundagi") for n in a["notes"])
            rows.append((a["number_score"], a["letter_score"], a["association_score"], a["segmentation_score"], hard_note, ok))
        print(f"  sahifa {k + 1}/{pages}: {len(rows)} juft", end="\r")
    return np.array(rows, dtype=float)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", type=int, default=40)
    ap.add_argument("--target", type=float, default=99.5)
    ap.add_argument("--mode", default="classical_ml")
    ap.add_argument("--seed", type=int, default=50_000)
    a = ap.parse_args()
    R = collect(a.pages, a.mode, a.seed)
    print(f"\n{len(R)} juft, xom aniqlik {100 * R[:, 5].mean():.1f}%")
    grid = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95]
    best = None
    for nm, lm, am, sm in itertools.product(grid, grid, grid, [0.5, 0.7, 0.9]):
        acc = (R[:, 0] >= nm) & (R[:, 1] >= lm) & (R[:, 2] >= am) & (R[:, 3] >= sm) & (R[:, 4] == 0)
        if acc.sum() == 0:
            continue
        prec = 100 * R[acc, 5].mean()
        cov = 100 * acc.mean()
        if prec >= a.target and (best is None or cov > best[0]):
            best = (cov, prec, nm, lm, am, sm)
    if best is None:
        print("Maqsadga erishadigan chegara topilmadi")
        return
    cov, prec, nm, lm, am, sm = best
    print(f"Tavsiya: number_min={nm} letter_min={lm} association_min={am} segmentation_min={sm} "
          f"-> qabul aniqligi {prec:.2f}%, qamrov {cov:.1f}%")


if __name__ == "__main__":
    main()
