"""Test varaqlarini ("1 a", "2 c", ...) o'qish aniqligi: jonli o'quvchi (live_test) va test_reader_v1.

Haqiqiy suratlar:  python -m app.omr.eval_test                 (tests/real_test/NN_x.jpg + labels.csv)
Sintetik varaqlar: python -m app.omr.eval_test --synthetic 30

labels.csv ustunlari: sahifa,savol,harf  (masalan: 01,1,a). Har bir surat uchun chiqadi:
harf aniqligi, to'liq to'g'ri varaqlar ulushi, javob vaqti. `--debug` bilan tests/real_test/debug/ ga
har bir suratning ramkalari chizilgan nusxasi yoziladi (asl surat koordinatalarida).
"""

from __future__ import annotations

import argparse
import csv
import re
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from . import live_test, test_reader_v1

REAL_TEST_DIR = Path(__file__).resolve().parent / "tests" / "real_test"
FILE_RE = re.compile(r"^(\d{2,3})_([a-z])\.jpg$")


@dataclass
class Tally:
    letters_ok: int = 0
    letters: int = 0
    sheets_ok: int = 0
    sheets: int = 0
    rows_ok: int = 0  # qatorlar soni kalit bilan teng chiqqan varaqlar
    ms: list[float] = field(default_factory=list)

    def add(self, got: list[str | None], key: str, ms: float) -> None:
        ok = sum(g == k for g, k in zip(got, key))
        self.letters_ok += ok
        self.letters += len(key)
        self.sheets += 1
        self.sheets_ok += ok == len(key) and len(got) == len(key)
        self.rows_ok += len(got) == len(key)
        self.ms.append(ms)

    def line(self, name: str) -> str:
        pct = lambda a, b: f"{100 * a / b:5.1f}%" if b else "  —  "
        return (f"{name:14s} harf {pct(self.letters_ok, self.letters)} ({self.letters_ok}/{self.letters})  "
                f"to'liq varaq {pct(self.sheets_ok, self.sheets)}  qatorlar soni to'g'ri {pct(self.rows_ok, self.sheets)}  "
                f"vaqt med {np.median(self.ms):.0f} ms, max {max(self.ms):.0f} ms" if self.ms else name)


def load_keys(folder: Path) -> dict[int, str]:
    """labels.csv -> {sahifa: "acdb..."} (savol raqami tartibida; tushib qolgan savol '?')."""
    rows: dict[int, dict[int, str]] = {}
    with open(folder / "labels.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.setdefault(int(r["sahifa"]), {})[int(r["savol"])] = r["harf"].strip().lower()
    return {p: "".join(qs.get(i, "?") for i in range(1, max(qs) + 1)) for p, qs in rows.items()}


def by_question(rows: list[dict], n: int) -> list[str | None]:
    """Jonli natija -> savollar tartibidagi harflar. Ishonchli o'qilgan raqam bo'lsa, shunga yoziladi."""
    out: list[str | None] = [None] * n
    for i, r in enumerate(rows):
        q = r["number_read"] if r["number_read"] and r["number_conf"] >= 0.8 and 1 <= r["number_read"] <= n else i + 1
        if q <= n and out[q - 1] is None:
            out[q - 1] = r["letter"]
    return out


def draw(img: np.ndarray, res: dict, key: str) -> np.ndarray:
    vis = img.copy()
    H, W = img.shape[:2]
    for i, r in enumerate(res["rows"]):
        x0, y0, x1, y1 = (np.array(r["letter_box"]) * [W, H, W, H]).astype(int)
        rx0, ry0, rx1, ry1 = (np.array(r["row_box"]) * [W, H, W, H]).astype(int)
        good = i < len(key) and key[i] == r["letter"]
        col = (40, 170, 40) if good else (40, 40, 220)
        cv2.rectangle(vis, (rx0, ry0), (rx1, ry1), (200, 200, 200), 1)
        cv2.rectangle(vis, (x0, y0), (x1, y1), col, 2)
        cv2.putText(vis, f'{r["number_read"]}:{r["letter"]}', (x1 + 6, y1), cv2.FONT_HERSHEY_SIMPLEX, 0.7, col, 2)
    return vis


def run_real(folder: Path, debug: bool) -> tuple[Tally, Tally]:
    keys = load_keys(folder)
    live, v1 = Tally(), Tally()
    for path in sorted(folder.glob("*.jpg")):
        m = FILE_RE.match(path.name)
        if not m or int(m.group(1)) not in keys:
            continue
        key = keys[int(m.group(1))]
        img = cv2.imread(str(path))
        if max(img.shape[:2]) > 1280:  # telefon kadri bilan bir xil o'lcham
            s = 1280 / max(img.shape[:2])
            img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        res = live_test.read_frame(img, len(key))
        got = by_question(res["rows"], len(key))
        live.add(got, key, res["ms"])
        t = time.perf_counter()
        _, _, ans = test_reader_v1.read_answers(img)
        v1.add([a["letter"] for a in ans], key, (time.perf_counter() - t) * 1000)
        errs = [f"{i + 1}: {g or '—'}≠{k}" for i, (g, k) in enumerate(zip(got, key)) if g != k]
        print(f"{path.name:10s} {len(res['rows']):2d} qator  {''.join(g or '·' for g in got)}  kalit {key}  "
              f"{res['ms']:4d} ms  {'OK' if not errs else 'xato: ' + ', '.join(errs)}")
        if debug:
            (folder / "debug").mkdir(exist_ok=True)
            cv2.imwrite(str(folder / "debug" / path.name), draw(img, res, key))
    return live, v1


def run_synthetic(n: int) -> dict[str, tuple[Tally, Tally]]:
    from . import testsheet

    out = {}
    for name, kw in (("foto", {}), ("burilgan 12°", {"rotate": 12}), ("kichik ×0.5", {"scale": 0.5})):
        live, v1 = Tally(), Tally()
        for seed in range(n):
            page, key, rows = testsheet.make_sheet(seed)
            img, _ = testsheet.photo(page, rows, seed, **kw)
            res = live_test.read_frame(img, len(key))
            live.add(by_question(res["rows"], len(key)), key, res["ms"])
            t = time.perf_counter()
            _, _, ans = test_reader_v1.read_answers(img)
            v1.add([a["letter"] for a in ans], key, (time.perf_counter() - t) * 1000)
        out[name] = (live, v1)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=REAL_TEST_DIR)
    ap.add_argument("--synthetic", type=int, default=0, help="haqiqiy suratlar o'rniga N ta sintetik varaq")
    ap.add_argument("--debug", action="store_true")
    a = ap.parse_args()
    if a.synthetic:
        for name, (live, v1) in run_synthetic(a.synthetic).items():
            print(f"— {name}")
            print(live.line("  jonli"))
            print(v1.line("  v1"))
        return
    if not (a.dir / "labels.csv").exists():
        raise SystemExit(f"{a.dir}/labels.csv yo'q: avval test varaqlarini lab orqali saqlang")
    live, v1 = run_real(a.dir, a.debug)
    print()
    print(live.line("jonli"))
    print(v1.line("v1"))


if __name__ == "__main__":
    main()
