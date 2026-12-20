"""Daftardagi test javoblarini ("1 a", "2 c", ...) AI'siz, model o'qitmasdan o'qish.

Qanday ishlaydi:
  1. Siyohni ajratish (omr_v2 dagi tayyorlash: yorug'lik, katak, qizil chiziq).
  2. Belgilarni qatorlarga guruhlash. Har qatorda eng o'ngdagi belgi - harf, chapdagilar - raqam.
  3. Raqamni o'qish shart emas: qatorlar tartibi 1, 2, 3, ... (ixtiyoriy tekshiruv sifatida).
  4. Harfni shakliga qarab aniqlash (4 ta harf uchun oddiy qoidalar):
       - tepaga chiqqan uzun chiziq yo'q, ichida yopiq teshik yo'q  -> c
       - tepaga chiqqan uzun chiziq yo'q, teshik bor                -> a
       - uzun chiziq bor, u chap tomonda                            -> b
       - uzun chiziq bor, u o'ng tomonda                            -> d

Ishlatish (backend/ papkasidan): python -m app.omr.test_reader_v1 rasm.jpg [--key abcd...] [--out debug.jpg]
"""

import argparse

import cv2
import numpy as np

from . import omr_v2 as v2

CELL = 80  # bu rejimda harflar kattaroq bo'lsin: bitta katak = 80px


def ink_image(img0, cell=CELL):
    img, masks, _, _, _ = v2.prepare(img0, cell_px=cell)  # global v2.C o'zgartirilmaydi
    return img, masks


def prepared(img0, cell=CELL, max_side=None):
    """Jonli rejim uchun: ishchi rasm, maskalar, ishchi katak (px) va asl kadrga qaytarish uchun R, s."""
    img, masks, grid_cell, R, s = v2.prepare(img0, cell_px=cell, max_side=max_side)
    return img, masks, grid_cell * s, R, s


def components(ink, CELL=CELL):
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink)
    out = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < CELL * 1.2 or h < CELL * 0.2:  # dog'lar va mayda nuqtalar
            continue
        if w < h * 0.22 and a < w * h * 0.9 and h > CELL * 0.5 and (lab[y : y + h, x : x + w] == i).mean() > 0.6:
            continue  # tik ingichka to'g'ri chiziq bo'lagi (katak qoldig'i), "1" emas: "1" kamroq to'ldirilgan
        if h < w * 0.22 and w > CELL * 0.5:
            continue  # yotiq chiziq qoldig'i
        out.append({"id": i, "x": x, "y": y, "w": w, "h": h, "cx": x + w / 2, "cy": y + h / 2,
                    "mask": (lab[y : y + h, x : x + w] == i).astype(np.uint8) * 255})
    return out


def group_rows(comps, CELL=CELL, gap=1.2):
    comps = sorted(comps, key=lambda c: c["cy"])
    rows = []
    for c in comps:
        if rows and abs(c["cy"] - np.mean([r["cy"] for r in rows[-1]])) < CELL * 0.45:
            rows[-1].append(c)
        else:
            rows.append([c])
    rows = [sorted(r, key=lambda c: c["x"]) for r in rows]
    # har qatorda faqat bir-biriga yaqin turgan yozuvlar guruhini qoldiramiz (uzoqdagi qoldiqlar tashlanadi)
    clean = []
    for r in rows:
        hmed = float(np.median([c["h"] for c in r]))
        groups, cur = [], [r[0]]
        for c in r[1:]:
            if c["x"] - (cur[-1]["x"] + cur[-1]["w"]) > hmed * gap:
                groups.append(cur); cur = [c]
            else:
                cur.append(c)
        groups.append(cur)
        clean.append(max(groups, key=lambda g: sum(c["w"] * c["h"] for c in g)))
    rows = clean
    # bitta belgidan iborat "qator" - odatda dog' yoki bo'lingan raqam bo'lagi, tashlab yuboramiz
    return [r for r in rows if len(r) >= 2]


def letter_features(c, x_height):
    m = c["mask"]
    h, w = m.shape
    # ichki yopiq teshiklar (a, b, d da bor; c da yo'q)
    padded = cv2.copyMakeBorder(m, 2, 2, 2, 2, cv2.BORDER_CONSTANT, value=0)
    k = max(3, int(round(h * 0.12)) | 1)  # harf o'lchamiga mos: halqadagi kichik uzilishlarni ulash
    closed = cv2.morphologyEx(padded, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    cnts, hier = cv2.findContours(closed, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    hole_cnts = [cn for i, cn in enumerate(cnts) if hier[0][i][3] != -1 and cv2.contourArea(cn) > (x_height * 0.18) ** 2]
    holes = len(hole_cnts)
    # eng katta halqaning joyi: b/d da halqa pastda (tepasi harf balandligining ~40%+ qismida), a da tepadan boshlanadi
    hole_top, hole_cx, stem_rel = None, None, 0.0
    if hole_cnts:
        hx, hy, hw, hh = cv2.boundingRect(max(hole_cnts, key=cv2.contourArea))
        hole_top = (hy - 2) / h
        hole_cx = (hx - 2 + hw / 2) / w
        above = m[: max(1, hy - 2), :]  # halqa ustidagi siyoh = b/d ning tik chizig'i
        ys_, xs_ = np.nonzero(above)
        stem_rel = (xs_.mean() / w - hole_cx) if len(xs_) else 0.0
    # tepa qism (balandlikning yuqori 30%): b va d da u faqat bitta ingichka ustun (chap yoki o'ng),
    # a va c da esa yoy butun eni bo'ylab cho'zilgan. Bu harfning bo'yiga bog'liq emas.
    top = m[: max(2, int(h * 0.30)), :]
    ys, xs = np.nonzero(top)
    if len(xs):
        lo, hi = np.percentile(xs, 5), np.percentile(xs, 95)
        span = (hi - lo + 1) / w
        center = ((lo + hi) / 2) / w
    else:
        span, center = 1.0, 0.5
    # b/d: tepada faqat chetdagi ingichka ustun (eni < 28%, chetga yaqin)
    stem = span < 0.28 and (center < 0.3 or center > 0.7)
    side = None if not stem else ("left" if center < 0.5 else "right")
    return {"holes": holes, "hole_top": None if hole_top is None else round(hole_top, 2),
            "hole_cx": None if hole_cx is None else round(hole_cx, 2), "stem_rel": round(float(stem_rel), 2), "stem": stem, "side": side, "top_span": round(span, 2), "top_center": round(center, 2),
            "h_ratio": round(h / x_height, 2)}


def classify(f):
    """Ishonch = qiymat chegaradan qanchalik uzoqligi. Chegaraga yaqin bo'lsa - "noaniq"."""
    span = f["top_span"]
    if f["holes"] >= 1 and f["hole_top"] is not None:
        if f["hole_top"] > 0.33:  # halqa ustida chiziq bor -> b yoki d
            conf = min(1.0, 0.5 + (f["hole_top"] - 0.33) / 0.2)
            # tik chiziq halqadan chapda -> b, o'ngda -> d
            return ("b" if f["stem_rel"] < 0 else "d"), round(conf * min(1.0, 0.5 + abs(f["stem_rel"]) / 0.15), 2)
        conf = min(1.0, 0.5 + (0.33 - f["hole_top"]) / 0.2)
        return "a", round(conf, 2)
    if f["stem"]:
        conf = min(1.0, 0.5 + (0.28 - span) / 0.2)
        return ("b" if f["side"] == "left" else "d"), round(conf, 2)
    if f["holes"] >= 1:
        conf = min(1.0, 0.5 + (span - 0.28) / 0.6)
        return "a", round(conf, 2)
    conf = min(1.0, 0.5 + (span - 0.28) / 0.3)
    return "c", round(conf, 2)


def read_answers(img0):
    """Qatorlarni o'rtacha chegaradagi maskadan topadi, har bir harfni 3 ta maskada o'qib, ovoz beradi."""
    img, masks = ink_image(img0)
    answers = answers_from(masks, CELL)
    return img, masks[1], answers


def answers_from(masks, CELL=CELL, gap=1.2, keep_rows=False):
    """Tayyor maskalardan qatorlar va harflar. keep_rows=True: har javobga qator bo'laklari ("row") ham qo'shiladi."""
    ink = masks[1]
    rows = group_rows(components(ink, CELL), CELL, gap)
    letters = [r[-1] for r in rows]
    # x_height: harflarning odatiy balandligi (a va c lar ko'pchilik bo'lgani uchun mediana mos)
    x_height = float(np.median([l["h"] for l in letters])) if letters else CELL * 0.6
    answers = []
    for k, r in enumerate(rows, 1):
        letter = r[-1]
        votes = []
        x, y, w, h = letter["x"], letter["y"], letter["w"], letter["h"]
        for mk in masks:
            sub = mk[y : y + h, x : x + w]
            n, lab, st, _ = cv2.connectedComponentsWithStats(sub)
            if n <= 1:
                continue
            big = 1 + int(np.argmax(st[1:, 4]))  # shu maskadagi harfning asosiy bo'lagi
            c2 = dict(letter, mask=(lab == big).astype(np.uint8) * 255)
            votes.append(classify(letter_features(c2, x_height)))
        f = letter_features(letter, x_height)
        if votes:
            chars = [v[0] for v in votes]
            ch = max(set(chars), key=chars.count)
            conf = round(float(np.mean([v[1] for v in votes if v[0] == ch])) * chars.count(ch) / len(votes), 2)
        else:
            ch, conf = classify(f)
        answers.append({"q": k, "letter": ch, "conf": conf, "features": f,
                        "number_box": [int(min(c["x"] for c in r[:-1])), int(min(c["y"] for c in r[:-1])),
                                       int(max(c["x"] + c["w"] for c in r[:-1])), int(max(c["y"] + c["h"] for c in r[:-1]))],
                        "letter_box": [int(letter["x"]), int(letter["y"]), int(letter["x"] + letter["w"]), int(letter["y"] + letter["h"])],
                        **({"row": r} if keep_rows else {})})
    return answers


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--key", default="")
    ap.add_argument("--out", default="test_debug.jpg")
    a = ap.parse_args()
    img, ink, answers = read_answers(cv2.imread(a.image))
    vis = img.copy()
    ok = 0
    for ans in answers:
        x0, y0, x1, y1 = ans["letter_box"]
        right = a.key and ans["q"] <= len(a.key) and a.key[ans["q"] - 1] == ans["letter"]
        ok += bool(right)
        col = (40, 170, 40) if (right or not a.key) else (40, 40, 220)
        cv2.rectangle(vis, (x0 - 6, y0 - 6), (x1 + 6, y1 + 6), col, 3)
        cv2.putText(vis, f'{ans["q"]}:{ans["letter"]}', (x1 + 14, y1 - 4), cv2.FONT_HERSHEY_SIMPLEX, 1.1, col, 3)
        print(ans["q"], ans["letter"], "ishonch", ans["conf"], {k: v for k, v in ans["features"].items() if k in ("hole_top", "stem_rel")}, "" if not a.key else ("OK" if right else f"XATO (kalit: {a.key[ans['q']-1]})"))
    if a.key:
        print(f"\n{ok}/{len(a.key)} to'g'ri")
    cv2.imwrite(a.out, vis)


if __name__ == "__main__":
    main()
