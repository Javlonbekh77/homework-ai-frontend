"""Haqiqiy daftar suratlarida o'lchash: tests/real/NN_x.jpg va tests/real/labels.csv (sahifa, misol, javob).

backend/ ichidan:  python -m app.omr.eval [--dir app/omr/tests/real] [--no-debug]

Foizlar (har biri alohida):
  TOPISH   - labels.csv dagi misollarning nechtasi uchun o'ralgan misol raqami topildi;
  BOG'LASH - topilganlarning nechtasiga javob ramkasi bog'landi;
  O'QISH   - misol raqami to'g'ri o'qilgani (topilganlardan) va javob to'g'ri o'qilgani
             (bog'langanlardan; noto'g'ri ramkaga bog'langan javob ham shu yerda xato bo'ladi);
  TO'LIQ   - misol ham, javob ham to'g'ri (barcha misollardan).

labels.csv da koordinatalar yo'q, shuning uchun topilgan misol labels.csv dagi qatorga
quyidagicha moslanadi: avval o'qilgan raqam bo'yicha, keyin qolganlari joylashuv bo'yicha -
ikki moslangan misol orasidagi topilganlar soni shu oraliqdagi misollar soniga teng bo'lsa,
ular tartib bilan juftlanadi (misol raqami noto'g'ri o'qilsa ham javobi baholanadi).

Har bir surat uchun debug rasmi tests/real/debug/ ga yoziladi.
"""

from __future__ import annotations

import argparse
import csv
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from .reader import Item, PageResult, Shape, read_page

HERE = Path(__file__).resolve().parent
FILE_GLOB = "[0-9][0-9]*_[a-z].jpg"

ROLE_COLORS = {  # BGR
    "problem": (20, 110, 240),  # olov
    "answer": (60, 170, 40),  # yashil
    "in_work": (150, 150, 150),  # kulrang
    "unassigned": (200, 60, 200),
}


@dataclass
class Score:
    labels: int = 0
    found: int = 0
    paired: int = 0
    problem_ok: int = 0
    answer_ok: int = 0
    full_ok: int = 0
    extra: int = 0

    def add(self, o: "Score") -> None:
        for k in self.__dataclass_fields__:
            setattr(self, k, getattr(self, k) + getattr(o, k))


@dataclass
class PhotoReport:
    file: str
    score: Score
    errors: list[str] = field(default_factory=list)
    ms: int = 0


def load_labels(folder: Path) -> dict[int, dict[str, str]]:
    out: dict[int, dict[str, str]] = {}
    path = folder / "labels.csv"
    if not path.exists():
        return out
    with path.open(newline="") as f:
        for r in csv.DictReader(f):
            if r.get("sahifa"):
                out.setdefault(int(r["sahifa"]), {})[r["misol"].strip()] = r["javob"].strip()
    return out


def _num(s: str) -> float:
    try:
        return float(s)
    except ValueError:
        return float("nan")


def match(items: list[Item], labels: dict[str, str]) -> dict[int, str]:
    """Topilgan misol (indeks) -> labels.csv dagi misol raqami."""
    order = sorted(range(len(items)), key=lambda i: items[i].problem.rect[1])
    got: dict[int, str] = {}
    used: set[str] = set()
    for i in order:  # 1) o'qilgan raqam bo'yicha
        t = items[i].problem.text
        if t in labels and t not in used:
            got[i] = t
            used.add(t)
    # 2) ikki moslangan misol orasidagi oraliqlar: soni teng bo'lsa tartib bilan
    anchors = [(-1, float("-inf"))] + [(k, _num(got[i])) for k, i in enumerate(order) if i in got] + [(len(order), float("inf"))]
    free = sorted((m for m in labels if m not in used), key=_num)
    for (ka, va), (kb, vb) in zip(anchors, anchors[1:]):
        run = [order[k] for k in range(ka + 1, kb)]
        cands = [m for m in free if va < _num(m) < vb]
        if run and len(run) == len(cands):
            for i, m in zip(run, cands):
                got[i] = m
                used.add(m)
    return got


def evaluate(res: PageResult, labels: dict[str, str]) -> tuple[Score, list[str], dict[int, str]]:
    sc = Score(labels=len(labels))
    errors: list[str] = []
    got = match(res.items, labels)
    for i, it in enumerate(res.items):
        misol = got.get(i)
        if misol is None:
            sc.extra += 1
            errors.append(f"ortiqcha: labels.csv da yo'q misol topildi (o'qildi {it.problem.text or '?'})")
            continue
        sc.found += 1
        p_ok = it.problem.text == misol
        sc.problem_ok += p_ok
        if not p_ok:
            errors.append(f"{misol}-misol: raqam {misol} o'rniga {it.problem.text or '(bo`sh)'} o'qildi ({it.problem.conf:.0%})")
        if it.answer is None:
            errors.append(f"{misol}-misol: javob ramkasi bog'lanmadi")
            continue
        sc.paired += 1
        want = labels[misol]
        a_ok = it.answer.text == want
        sc.answer_ok += a_ok
        sc.full_ok += a_ok and p_ok
        if not a_ok:
            errors.append(f"{misol}-misol: javob {want} o'rniga {it.answer.text or '(bo`sh)'} o'qildi ({it.answer.conf:.0%})")
    for m in sorted(set(labels) - set(got.values()), key=_num):
        errors.append(f"{m}-misol: topilmadi")
    return sc, errors, got


def draw_debug(img: np.ndarray, res: PageResult, labels: dict[str, str], got: dict[int, str], errors: list[str]) -> np.ndarray:
    vis = img.copy()
    k = max(1.0, max(img.shape[:2]) / 1400)
    th = max(2, round(2 * k))
    font = cv2.FONT_HERSHEY_SIMPLEX

    def text(s: str, org, color, scale=0.7):
        org = (int(org[0]), int(org[1]))
        cv2.putText(vis, s, org, font, scale * k, (255, 255, 255), th + 3, cv2.LINE_AA)
        cv2.putText(vis, s, org, font, scale * k, color, th, cv2.LINE_AA)

    for s in res.shapes:
        cv2.polylines(vis, [s.outline.astype(np.int32)], True, ROLE_COLORS.get(s.role, (0, 0, 255)), th)
    bad = (0, 0, 220)
    for i, it in enumerate(res.items):
        misol = got.get(i)
        x, y, w, h = it.problem.rect
        ok_p = misol is not None and it.problem.text == misol
        label = f"{it.problem.text or '?'}" + ("" if ok_p else f" (={misol})" if misol else " ?")
        text(label, (x, y - 6 * k), ROLE_COLORS["problem"] if ok_p else bad)
        if it.answer is not None:
            ax, ay, aw, ah = it.answer.rect
            cv2.line(vis, (x + w, y + h // 2), (ax, ay + ah // 2), ROLE_COLORS["answer"], max(1, th - 1), cv2.LINE_AA)
            want = labels.get(misol) if misol else None
            ok_a = want is not None and it.answer.text == want
            s = f"{it.answer.text or '?'} {it.answer.conf:.0%}" + ("" if ok_a or want is None else f" (={want})")
            text(s, (ax, ay + ah + 24 * k), ROLE_COLORS["answer"] if ok_a else bad)
    # xatolar ro'yxati - pastki chap burchakda
    y = vis.shape[0] - 14 * k * (len(errors[:14]) * 2 + 1)
    for e in errors[:14]:
        text(e, (12 * k, y), bad, 0.55)
        y += 28 * k
    return vis


def run(folder: Path, debug: bool = True) -> tuple[Score, list[PhotoReport]]:
    labels = load_labels(folder)
    out_dir = folder / "debug"
    total, reports = Score(), []
    for path in sorted(folder.glob(FILE_GLOB)):
        page = int(path.name.split("_")[0])
        page_labels = labels.get(page, {})
        img = cv2.imread(str(path))
        if img is None:
            reports.append(PhotoReport(path.name, Score(), ["surat o'qilmadi"]))
            continue
        t0 = time.perf_counter()
        res = read_page(img)
        ms = round((time.perf_counter() - t0) * 1000)
        sc, errors, got = evaluate(res, page_labels)
        if not page_labels:
            errors.insert(0, "labels.csv da bu sahifa uchun javoblar yo'q")
        total.add(sc)
        reports.append(PhotoReport(path.name, sc, errors, ms))
        if debug:
            out_dir.mkdir(exist_ok=True)
            cv2.imwrite(str(out_dir / path.name), draw_debug(img, res, page_labels, got, errors), [cv2.IMWRITE_JPEG_QUALITY, 85])
    return total, reports


def pct(a: int, b: int) -> str:
    return f"{a / b:.0%}" if b else "—"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=HERE / "tests" / "real")
    ap.add_argument("--no-debug", action="store_true")
    a = ap.parse_args()
    total, reports = run(a.dir, debug=not a.no_debug)
    if not reports:
        print(f"{a.dir} da surat yo'q (NN_x.jpg)")
        return
    print(f"{'surat':<10} {'misol':>5} {'TOPISH':>7} {'BOGLASH':>8} {'O`QISH misol':>13} {'O`QISH javob':>13} {'TO`LIQ':>7} {'ms':>6}")
    for r in reports:
        s = r.score
        print(f"{r.file:<10} {s.labels:>5} {pct(s.found, s.labels):>7} {pct(s.paired, s.found):>8} "
              f"{pct(s.problem_ok, s.found):>13} {pct(s.answer_ok, s.paired):>13} {pct(s.full_ok, s.labels):>7} {r.ms:>6}")
    s = total
    print("-" * 78)
    print(f"{'JAMI':<10} {s.labels:>5} {pct(s.found, s.labels):>7} {pct(s.paired, s.found):>8} "
          f"{pct(s.problem_ok, s.found):>13} {pct(s.answer_ok, s.paired):>13} {pct(s.full_ok, s.labels):>7}")
    print(f"\nTOPISH {pct(s.found, s.labels)} ({s.found}/{s.labels}) | BOG'LASH {pct(s.paired, s.found)} ({s.paired}/{s.found}) | "
          f"O'QISH: misol {pct(s.problem_ok, s.found)} ({s.problem_ok}/{s.found}), javob {pct(s.answer_ok, s.paired)} ({s.answer_ok}/{s.paired}) | "
          f"ortiqcha topilgan {s.extra}")
    bad = [r for r in reports if r.errors]
    if bad:
        print("\nXatolar:")
        for r in bad:
            print(f"  {r.file}")
            for e in r.errors:
                print(f"    - {e}")
    if not a.no_debug:
        print(f"\nDebug rasmlar: {a.dir / 'debug'}")


if __name__ == "__main__":
    main()
