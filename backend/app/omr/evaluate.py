"""reader.read_page (yoki --reader v1) ni proto.py dagi sintetik sahifalarda o'lchaydi.

backend/ ichidan:  python -m app.omr.evaluate --photo --pages 30 [--jpeg 85]
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import proto  # noqa: E402

from . import reader, reader_v1  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--photo", action="store_true")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--pages", type=int, default=30)
    ap.add_argument("--reader", choices=["v2", "v1"], default="v2", help="v1 - eski doira/to'rtburchak konturlari")
    ap.add_argument("--jpeg", type=int, default=0, help="qo'shimcha JPEG siqish sifati (0 — yo'q)")
    a = ap.parse_args()

    read_page = reader.read_page if a.reader == "v2" else reader_v1.read_page
    n = found = paired = q_ok = a_ok = 0
    for s in range(a.seed, a.seed + a.pages):
        page, truth, spots = proto.make_page(s)
        M = np.eye(3, dtype=np.float32)
        if a.photo:
            page, M = proto.photo_effects(page, s)
        if a.jpeg:
            page = cv2.imdecode(cv2.imencode(".jpg", page, [cv2.IMWRITE_JPEG_QUALITY, a.jpeg])[1], cv2.IMREAD_COLOR)
        warp = lambda p: tuple(cv2.perspectiveTransform(np.float32([[p]]), M)[0, 0])  # noqa: E731
        res = read_page(page)
        W, H = page.shape[1], page.shape[0]
        sx, sy = W / res.width, H / res.height
        for t in spots:
            n += 1
            circle, box = warp(t["circle"]), warp(t["box"])
            hit = None
            for it in res.items:
                x, y, w, h = it.problem.rect
                if math.dist(((x + w / 2) * sx, (y + h / 2) * sy), circle) < 45:
                    hit = it
                    break
            if hit is None:
                continue
            found += 1
            if hit.answer is not None:
                x, y, w, h = hit.answer.rect
                paired += math.dist(((x + w / 2) * sx, (y + h / 2) * sy), box) < 45
            q_ok += hit.problem.text == t["q"]
            a_ok += hit.answer is not None and hit.answer.text == str(truth[t["q"]])
    print(f"[{a.reader}] {'photo' if a.photo else 'clean'}{f' +jpeg{a.jpeg}' if a.jpeg else ''}: {a.pages} sahifa, {n} misol | "
          f"doira {found / n:.0%} | bog'landi {paired / n:.0%} | misol raqami {q_ok / n:.0%} | javob {a_ok / n:.0%}")


if __name__ == "__main__":
    main()
