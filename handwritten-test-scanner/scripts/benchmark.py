"""Benchmark: sintetik sahifalar (EMNIST test belgilari) va mavjud bo'lsa haqiqiy suratlar.

    python -m scripts.benchmark [--mode classical_ml|strict_algorithm|both] [--pages 4] [--seed 100] [--errors]

Sintetik natijalar haqiqiy daftar suratlari o'rnini bosmaydi: ular hisobotda alohida ko'rsatiladi.
"""

from __future__ import annotations

import argparse
import json
import resource
import sys
import time
from pathlib import Path

from app.services.evaluation import TruthPair, score_page, summarize
from app.services.recognition_service import recognize
from app.utils.synthetic import make_page

SUITE = [
    # (nom, savollar, joylashuv, qo'shimcha)
    ("A_bitta_ustun", 10, "A", {}),
    ("B_teng_ustunlar", 10, "B", {}),
    ("C_notekis_ustunlar", 11, "C", {}),
    ("D_qatorlab", 10, "D", {}),
    ("E_100_savol", 100, "E", {}),
    ("E_50_savol", 50, "E", {}),
    ("R_aralash_tartib", 20, "R", {}),
    ("1_savol", 1, "A", {}),
    ("burilgan_perspektiva", 20, "B", {"rotate": 6, "perspective": 0.03}),
    ("qora_ruchka", 10, "A", {"ink": "black"}),
    ("binafsha_chiziqli", 10, "B", {"ink": "purple", "paper": "lined"}),
    ("oq_qogoz", 10, "C", {"paper": "plain"}),
    ("katta_harflar", 10, "A", {"upper": 1.0}),
    ("ajratuvchilar", 10, "A", {"separators": True}),
    ("yetishmagan_4_7", 10, "A", {"missing": [4, 7]}),
    ("takror_3", 10, "B", {"duplicate": [3]}),
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="both")
    ap.add_argument("--pages", type=int, default=3, help="har bir holat uchun sahifalar soni")
    ap.add_argument("--seed", type=int, default=100)
    ap.add_argument("--only", default="")
    ap.add_argument("--errors", action="store_true")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    modes = ["classical_ml", "strict_algorithm"] if a.mode == "both" else [a.mode]
    report: dict = {"note": "sintetik sahifalar: EMNIST test qismidagi haqiqiy qo'lyozma belgilaridan yig'ilgan", "modes": {}}
    for mode in modes:
        all_scores, times, rows = [], [], []
        miss_tp = miss_fp = miss_fn = 0
        dup_found = dup_total = 0
        for name, n, layout, kw in SUITE:
            if a.only and a.only not in name:
                continue
            scores = []
            for k in range(a.pages):
                seed = a.seed + 1000 * k + hash(name) % 997
                pg = make_page(n, layout, seed=seed, **kw)
                t = time.perf_counter()
                r = recognize(pg.image, mode, expected=n)
                times.append(time.perf_counter() - t)
                truth = [TruthPair(t.question, t.answer, t.number_center, t.letter_center) for t in pg.truth]
                sc = score_page(r, truth)
                scores.append(sc)
                if kw.get("missing"):
                    exp, got = set(kw["missing"]), set(r["missing_questions"])
                    miss_tp += len(exp & got); miss_fn += len(exp - got); miss_fp += len(got - exp)
                if kw.get("duplicate"):
                    dup_total += len(kw["duplicate"])
                    dup_found += sum(q in {d["question"] for d in r["duplicates"]} for q in kw["duplicate"])
                if a.errors and sc.errors:
                    print(f"  [{mode}] {name} seed={seed}: " + "; ".join(sc.errors[:8]), file=sys.stderr)
            all_scores += scores
            sm = summarize(scores)
            rows.append((name, sm))
        total = summarize(all_scores)
        total["missing_detection"] = {"tp": miss_tp, "fp": miss_fp, "fn": miss_fn}
        total["duplicate_detection"] = f"{dup_found}/{dup_total}"
        total["avg_time_ms"] = round(1000 * sum(times) / max(1, len(times)))
        total["max_time_ms"] = round(1000 * max(times or [0]))
        report["modes"][mode] = {"total": total, "cases": dict(rows)}
        print(f"\n== {mode} ==")
        print(f"{'holat':24} {'aniq juft':>9} {'topildi':>8} {'son':>6} {'harf':>6} {'juftl.':>6} {'qabul':>6} {'qabul aniqligi':>14}")
        for name, sm in rows:
            print(f"{name:24} {sm['exact_pair_accuracy_%']!s:>9} {sm['detected_%']!s:>8} {sm['number_accuracy_%']!s:>6} "
                  f"{sm['letter_accuracy_%']!s:>6} {sm['association_accuracy_%']!s:>6} {sm['coverage_%']!s:>6} {sm['accepted_precision_%']!s:>14}")
        print("JAMI:", json.dumps(total, ensure_ascii=False))
    peak_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024 if sys.platform == "darwin" else 1024)
    report["peak_rss_mb"] = round(peak_mb, 1)
    print(f"Eng yuqori xotira (RSS): {peak_mb:.0f} MB")
    if a.json:
        Path(a.json).write_text(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
