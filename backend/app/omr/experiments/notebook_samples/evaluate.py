"""Klassifikatorlarni baholash: (1) 1-2-sahifadagi toza namunalar, (2) 3-sahifadagi haqiqiy juftliklar.

Klassifikator = funksiya(masks: list[np.ndarray], role: "digit" | "letter" | None) -> list[(label, conf)].
role=None -> joy qoidasisiz (14 belgidan istalgani).
"""
from __future__ import annotations

import csv
import sys
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parents[3]))  # backend/

from pairs import page_pairs_split  # noqa: E402

DIGITS = "0123456789"
LETTERS = "abcd"
ALL = DIGITS + LETTERS


def load_dataset():
    rows = list(csv.DictReader(open(HERE / "dataset" / "labels.csv")))
    masks = [cv2.imread(str(HERE / "dataset" / r["file"]), 0) for r in rows]
    return rows, masks


def load_test():
    truth = {(int(r["row"]), int(r["col"])): r for r in csv.DictReader(open(HERE / "test_labels.csv"))}
    im = cv2.imread(str(HERE / "images" / "page_test.jpg"))
    return truth, page_pairs_split(im)


def eval_clean(clf, rows, masks, use_role=True, idx=None) -> dict:
    idx = range(len(rows)) if idx is None else idx
    ok, n, conf = 0, 0, Counter()
    for role in ("digit", "letter"):
        sel = [i for i in idx if (rows[i]["label"] in DIGITS) == (role == "digit")]
        if not sel:
            continue
        pred = clf([masks[i] for i in sel], role if use_role else None)
        for i, (p, _) in zip(sel, pred):
            n += 1
            ok += p == rows[i]["label"]
            if p != rows[i]["label"]:
                conf[f"{rows[i]['label']}->{p}"] += 1
    return {"acc": ok / max(n, 1), "n": n, "errors": conf.most_common(8)}


def eval_test(clf, truth, pairs, use_role=True, sure_only=True) -> dict:
    st = Counter()
    conf = Counter()
    details = []
    for p in pairs:
        t = truth.get((p.row, p.col))
        if t is None or (sure_only and t["sure"] != "1"):
            continue
        st["pairs"] += 1
        num = "".join(lab for lab, _ in clf([g.mask for g in p.digits], "digit" if use_role else None)) if p.digits else ""
        let = clf([p.letter.mask], "letter" if use_role else None)[0][0]
        st["num_ok"] += num == t["question"]
        st["let_ok"] += let == t["answer"]
        st["both_ok"] += (num == t["question"]) and (let == t["answer"])
        if let != t["answer"]:
            conf[f"{t['answer']}->{let}"] += 1
        details.append(f"{t['question']}{t['answer']}->{num}{let}")
    n = max(st["pairs"], 1)
    return {
        "pairs": st["pairs"],
        "savol_raqami_%": round(100 * st["num_ok"] / n, 1),
        "harf_%": round(100 * st["let_ok"] / n, 1),
        "juftlik_%": round(100 * st["both_ok"] / n, 1),
        "harf_xatolari": conf.most_common(),
        "details": details,
    }
