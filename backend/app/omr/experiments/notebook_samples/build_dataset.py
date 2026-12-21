"""1-2-sahifalardagi takroriy belgilardan dataset: har bir qator bitta belgi (yorliq qator tartibidan).

Natija: dataset/<belgi>/<sahifa>_<qator>_<i>.png (siyoh niqobi, oq fonda qora emas: 255 = siyoh)
        dataset/labels.csv, preview_<sahifa>.jpg (ko'z bilan tekshirish uchun)
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import cv2
import numpy as np

from segment import contact_sheet, glyphs, rows

HERE = Path(__file__).parent
PAGES = {
    "page_digits": list("11223344556677"),
    "page_letters": list("0088" "99" "aa" "bb" "cc" "dd"),
}
# pastki chekka chegarasi (undan pastda stol/qog'oz chekkasi shovqini)
BOTTOM = {"page_digits": 0.92, "page_letters": 0.985}


def page_rows(name: str):
    im = cv2.imread(str(HERE / "images" / f"{name}.jpg"))
    H, W = im.shape[:2]
    gs = [g for g in glyphs(im) if W * 0.02 < g.cx < W * 0.98]
    rs = [r for r in rows(gs) if len(r) >= 5]
    # pastki chetdagi shovqin (stol, qog'oz chekkasi)
    rs = [r for r in rs if np.median([g.cy for g in r]) < H * BOTTOM[name] and np.median([g.h for g in r]) > H * 0.012]
    return im, rs


def main() -> None:
    out = HERE / "dataset"
    out.mkdir(exist_ok=True)
    rows_csv = []
    for name, labels in PAGES.items():
        im, rs = page_rows(name)
        print(name, "qatorlar", len(rs), [len(r) for r in rs], file=sys.stderr)
        if len(rs) != len(labels):
            print(f"  OGOHLANTIRISH: {len(labels)} qator kutilgan", file=sys.stderr)
        flat, labs = [], []
        for ri, (r, lab) in enumerate(zip(rs, labels)):
            for gi, g in enumerate(r):
                d = out / lab
                d.mkdir(exist_ok=True)
                fn = d / f"{name}_{ri:02d}_{gi:02d}.png"
                pad = 4
                m = cv2.copyMakeBorder(g.mask, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
                cv2.imwrite(str(fn), m)
                rows_csv.append({"file": str(fn.relative_to(out)), "label": lab, "page": name, "row": ri, "x": g.x, "y": g.y, "w": g.w, "h": g.h})
                flat.append(g)
                labs.append(lab)
        cv2.imwrite(str(HERE / f"preview_{name}.jpg"), contact_sheet(im, flat, labs))
    with open(out / "labels.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows_csv[0]))
        w.writeheader()
        w.writerows(rows_csv)
    from collections import Counter
    print(Counter(r["label"] for r in rows_csv), file=sys.stderr)


if __name__ == "__main__":
    main()
