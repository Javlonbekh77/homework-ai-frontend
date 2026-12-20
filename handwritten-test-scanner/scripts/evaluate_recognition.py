"""Haqiqiy suratlarda baholash (ikkala rejim).

    python -m scripts.evaluate_recognition [--dir tests/fixtures/real] [--debug]

Papkada rasmlar va labels.csv (image,question,answer) bo'lishi kerak. labels.csv qo'lda, ko'z bilan
yoziladi (tanish natijasidan ko'chirilmaydi). --debug har bir rasm uchun debug/<rasm>_<rejim>/ ga 01..09 rasmlarini yozadi.
"""

from __future__ import annotations

import argparse
import csv
import time
from pathlib import Path

from app.config import ROOT, SETTINGS
from app.services.evaluation import TruthPair, score_page, summarize
from app.services.recognition_service import recognize
from app.utils.image_io import read_image


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(ROOT / "tests" / "fixtures" / "real"))
    ap.add_argument("--debug", action="store_true")
    a = ap.parse_args()
    folder = Path(a.dir)
    labels = folder / "labels.csv"
    if not labels.exists():
        print(f"{labels} yo'q. Suratlarni {folder} ga qo'ying va labels.csv yozing (image,question,answer).")
        return
    truth: dict[str, list[TruthPair]] = {}
    for row in csv.DictReader(open(labels)):
        truth.setdefault(row["image"], []).append(TruthPair(int(row["question"]), row["answer"].strip().upper()))
    print(f"{len(truth)} ta haqiqiy surat, {sum(map(len, truth.values()))} ta juft\n")
    for mode in ("classical_ml", "strict_algorithm"):
        scores = []
        for name, t in sorted(truth.items()):
            img = read_image(str(folder / name))
            dbg = SETTINGS.debug_dir / f"{Path(name).stem}_{mode}" if a.debug else None
            t0 = time.perf_counter()
            r = recognize(img, mode, expected=max(p.question for p in t), debug_dir=dbg)
            s = score_page(r, t, use_geometry=False)  # haqiqiy suratda koordinata haqiqati yo'q: savol raqami bo'yicha
            scores.append(s)
            print(f"[{mode}] {name}: aniq {s.exact}/{s.n_truth}, qabul {s.accepted} (xato qabul {s.accepted - s.accepted_exact}), "
                  f"{1000 * (time.perf_counter() - t0):.0f} ms" + (f" | {'; '.join(s.errors)}" if s.errors else ""))
        sm = summarize(scores)
        print(f"[{mode}] JAMI: aniq juft {sm['exact_pair_accuracy_%']}%, qabul aniqligi {sm['accepted_precision_%']}%, "
              f"qamrov {sm['coverage_%']}%, ko'rib chiqish {sm['review_rate_%']}%\n")
    print("Eslatma: haqiqiy suratlarda juftlash to'g'riligi alohida o'lchanmaydi (koordinata haqiqati yo'q).")


if __name__ == "__main__":
    main()
