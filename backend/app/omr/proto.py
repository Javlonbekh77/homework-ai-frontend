"""SmartCheck prototip: doiradagi misol raqami + to'rtburchakdagi javobni AI API'siz o'qish.

1) Sintetik "katakli daftar" sahifasi yasaydi (raqamlar sklearn'ning qo'lda yozilgan
   raqamlar to'plamidan olinadi, model ko'rmagan qismdan).
2) OpenCV bilan doira va to'rtburchaklarni topadi, ichidagi raqamlarni kichik
   SVM modeli bilan o'qiydi, har bir javobni o'z misoliga bog'laydi.
3) Natijani haqiqiy javoblar bilan solishtiradi.

Ishlatish:  python3 proto.py [--photo] [--seed N] [--out DIR] [--model cnn|svm]
            python3 proto.py --image rasm.jpg      (haqiqiy rasmni o'qish)
"""

import argparse
import json
import math
import os

import cv2
import numpy as np
from sklearn.datasets import load_digits
from sklearn.svm import SVC

# ---------------------------------------------------------------- raqam modeli

_digits = load_digits()
_rng0 = np.random.default_rng(0)
_idx = _rng0.permutation(len(_digits.images))
TRAIN_IDX, TEST_IDX = _idx[: len(_idx) // 2], _idx[len(_idx) // 2 :]


class SvmReader:
    """Asl prototip: sklearn 8x8 + SVM. Minusni shakl qoidasi bilan topadi."""

    handles_minus = False

    def __init__(self):
        x = _digits.data[TRAIN_IDX] / 16.0
        y = _digits.target[TRAIN_IDX]
        self.model = SVC(gamma=0.02, C=10, probability=True, random_state=0).fit(x, y)

    def read(self, crops):
        out = []
        for c in crops:
            vec = to_8x8(c)
            if vec is None:
                continue
            p = self.model.predict_proba(vec)[0]
            out.append((str(int(np.argmax(p))), float(p.max())))
        return out


class CnnReader:
    """MNIST + minus CNN (models/digits.onnx), onnxruntime orqali."""

    handles_minus = True

    def __init__(self):
        from digits import CLASSES, DigitModel, normalize

        path = os.environ.get("OMR_MODEL")
        self.classes, self.normalize, self.model = CLASSES, normalize, DigitModel(path) if path else DigitModel()

    def read(self, crops):
        vecs = [v for v in (self.normalize(c) for c in crops) if v is not None]
        if not vecs:
            return []
        p = self.model.predict_proba(np.stack(vecs))
        return [(self.classes[int(i)], float(m)) for i, m in zip(p.argmax(1), p.max(1))]


def train_model(kind="cnn"):
    return CnnReader() if kind == "cnn" else SvmReader()


def to_8x8(crop):
    """Oq fonda qora siyoh (0..255, siyoh=255) kesmani 8x8 ga, sklearn formatiga keltiradi."""
    ys, xs = np.nonzero(crop > 40)
    if len(xs) == 0:
        return None
    crop = crop[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    # sklearn raqamlari 8x8 maydonni to'liq egallaydi, shuning uchun kesmani cho'zamiz
    h, w = crop.shape
    if w < 0.45 * h:  # "1" kabi ingichka raqam: eniga cho'zilmasin, markazda tursin
        side = int(h * 0.5)
        crop = cv2.copyMakeBorder(crop, 0, 0, (side - w) // 2, side - w - (side - w) // 2, cv2.BORDER_CONSTANT, value=0)
    p = max(1, int(crop.shape[0] * 0.05))
    crop = cv2.copyMakeBorder(crop, p, p, p, p, cv2.BORDER_CONSTANT, value=0)
    # chiziq qalinligini sklearn raqamlaridagidek qilish (balandlikning ~10%)
    k = max(1, int(round(crop.shape[0] * 0.04)))
    crop = cv2.erode(crop, np.ones((k, k), np.uint8))
    small = cv2.resize(crop, (8, 8), interpolation=cv2.INTER_AREA).astype(np.float32)
    if small.max() > 0:
        small = small / small.max()
    return small.reshape(1, -1)


# ---------------------------------------------------------- sintetik sahifa

INK = (150, 40, 20)  # BGR: to'q ko'k ruchka
GRID = (225, 205, 175)  # och ko'k katak


def digit_glyph(rng, digit, height):
    """Model ko'rmagan to'plamdan berilgan raqamning qo'lyozma tasviri (siyoh=255)."""
    choices = [i for i in TEST_IDX if _digits.target[i] == digit]
    img = _digits.images[rng.choice(choices)]
    img = (img / 16.0 * 255).astype(np.uint8)
    w = int(height * rng.uniform(0.7, 0.9))
    g = cv2.resize(img, (w, height), interpolation=cv2.INTER_CUBIC)
    g = cv2.GaussianBlur(g, (3, 3), 0)
    _, g = cv2.threshold(g, 90, 255, cv2.THRESH_BINARY)
    return g


def stamp(page, mask, x, y, color):
    h, w = mask.shape
    region = page[y : y + h, x : x + w]
    m = (mask > 0)[..., None]
    region[:] = np.where(m, np.array(color, np.uint8), region)


def write_number(page, rng, text, x, y, height):
    for ch in text:
        if ch == "-":
            cv2.line(page, (x + 2, y + height // 2), (x + height // 2, y + height // 2), INK, 3, cv2.LINE_AA)
            x += height // 2 + 6
            continue
        g = digit_glyph(rng, int(ch), height)
        stamp(page, g, x, y + int(rng.integers(-3, 4)), INK)
        x += g.shape[1] + int(rng.integers(2, 7))
    return x


def hand_ellipse(page, rng, cx, cy, rx, ry):
    pts = []
    start = rng.uniform(0, 2 * math.pi)
    for t in np.linspace(0, 2 * math.pi * 1.06, 60):
        r = 1 + rng.normal(0, 0.025)
        pts.append((cx + rx * r * math.cos(t + start), cy + ry * r * math.sin(t + start)))
    cv2.polylines(page, [np.array(pts, np.int32)], False, INK, 3, cv2.LINE_AA)


def hand_box(page, rng, x0, y0, x1, y1):
    j = lambda: int(rng.integers(-4, 5))
    corners = [(x0 + j(), y0 + j()), (x1 + j(), y0 + j()), (x1 + j(), y1 + j()), (x0 + j(), y1 + j())]
    for a, b in zip(corners, corners[1:] + corners[:1]):
        b2 = (b[0] + int(rng.integers(-3, 6)), b[1] + int(rng.integers(-3, 6)))  # ozgina chiqib ketish
        cv2.line(page, a, b2, INK, 3, cv2.LINE_AA)


def make_page(seed, n_problems=6):
    rng = np.random.default_rng(seed)
    H, W = 1400, 1000
    page = np.full((H, W, 3), (246, 250, 252), np.uint8)
    for x in range(0, W, 40):
        cv2.line(page, (x, 0), (x, H), GRID, 1)
    for y in range(0, H, 40):
        cv2.line(page, (0, y), (W, y), GRID, 1)

    truth, spots = {}, []
    numbers = sorted(rng.choice(np.arange(1, 30), n_problems, replace=False).tolist())
    y = 90
    for q in numbers:
        answer = int(rng.integers(-20, 200))
        truth[str(q)] = answer
        # doiradagi misol raqami
        x_end = write_number(page, rng, str(q), 70, y, 34)
        cx, cy = (70 + x_end) // 2, y + 17
        hand_ellipse(page, rng, cx, cy, max(32, (x_end - 70) // 2 + 18), 30)
        # yechim (qoralama) - doira ham, to'rtburchak ham emas
        xw = 170
        for _ in range(rng.integers(2, 4)):
            xw = write_number(page, rng, str(int(rng.integers(2, 99))), xw, y + int(rng.integers(-6, 8)), 30)
            cv2.line(page, (xw + 4, y + 15), (xw + 18, y + 15), INK, 2, cv2.LINE_AA)  # minus/tenglik izi
            xw += 30
        # to'rtburchakdagi javob
        ax = int(rng.integers(max(xw + 30, 560), 700))
        ax_end = write_number(page, rng, str(answer), ax, y, 36)
        hand_box(page, rng, ax - 16, y - 16, ax_end + 14, y + 52)
        spots.append({"q": str(q), "circle": (cx, cy), "box": ((ax - 16 + ax_end + 14) // 2, y + 18)})
        y += int(rng.integers(170, 215))
    return page, truth, spots


def photo_effects(page, seed):
    """Telefon surati kabi: perspektiva, soya, shovqin, JPEG."""
    rng = np.random.default_rng(seed + 100)
    H, W = page.shape[:2]
    src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    d = lambda s: rng.uniform(-s, s)
    dst = np.float32([[40 + d(25), 30 + d(25)], [W - 30 + d(25), 50 + d(25)], [W - 60 + d(25), H - 20 + d(25)], [20 + d(25), H - 50 + d(25)]])
    M = cv2.getPerspectiveTransform(src, dst)
    out = cv2.warpPerspective(page, M, (W, H), borderValue=(90, 90, 90))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    shade = 0.62 + 0.38 * (xx / W) * (0.7 + 0.3 * yy / H)  # chap tomonda soya
    out = np.clip(out.astype(np.float32) * shade[..., None] + rng.normal(0, 6, out.shape), 0, 255).astype(np.uint8)
    ok, enc = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 70])
    return cv2.imdecode(enc, cv2.IMREAD_COLOR), M


# ---------------------------------------------------------------- o'qish

def ink_mask(img):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # yorug'likni tekislash: fonni katta blur bilan topib bo'lish
    bg = cv2.medianBlur(cv2.resize(gray, None, fx=0.25, fy=0.25), 21)
    bg = cv2.resize(bg, (gray.shape[1], gray.shape[0]))
    norm = cv2.divide(gray, bg, scale=255)
    _, mask = cv2.threshold(norm, 170, 255, cv2.THRESH_BINARY_INV)
    # katak chiziqlari qolsa: butun sahifa bo'ylab cho'zilgan juda uzun chiziqlarni olib tashlash
    for k in [(160, 1), (1, 160)]:
        lines = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, k))
        mask = cv2.subtract(mask, lines)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    return mask


def classify_shape(cnt):
    area = cv2.contourArea(cnt)
    peri = cv2.arcLength(cnt, True)
    if area < 1500 or peri == 0:
        return None
    x, y, w, h = cv2.boundingRect(cnt)
    if w > 400 or h > 200:
        return None
    hull = cv2.convexHull(cnt)
    solidity = area / max(cv2.contourArea(hull), 1)
    rect_fill = area / (w * h)
    approx = cv2.approxPolyDP(hull, 0.04 * cv2.arcLength(hull, True), True)
    if solidity < 0.85:
        return None
    if len(approx) == 4 and rect_fill > 0.8:
        return "box"
    if rect_fill < 0.84:  # ellips to'rtburchakning ~78% ini egallaydi
        return "circle"
    return None


def read_inside(mask, cnt, model):
    """Shakl ichidagi raqamlarni chapdan o'ngga o'qiydi. (matn, ishonch) qaytaradi."""
    inner = np.zeros_like(mask)
    cv2.drawContours(inner, [cnt], -1, 255, -1)
    inner = cv2.erode(inner, np.ones((13, 13), np.uint8))  # chegara chizig'ini kesib tashlash
    content = cv2.bitwise_and(mask, inner)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(content)
    parts = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 25]
    parts.sort(key=lambda i: stats[i, cv2.CC_STAT_LEFT])
    if not parts:
        return "", 0.0
    heights = [stats[i, cv2.CC_STAT_HEIGHT] for i in parts]
    text, confs, crops = "", [], []

    def flush():
        nonlocal text, crops
        for ch, conf in model.read(crops):
            text += ch
            confs.append(conf)
        crops = []

    for i in parts:
        x, y, w, h = stats[i, :4]
        if not model.handles_minus and h < 0.4 * max(heights) and w > 1.5 * h:  # yotiq qisqa chiziq = minus
            flush()
            text += "-"
            continue
        crops.append(((labels == i) * 255).astype(np.uint8)[y : y + h, x : x + w])
    flush()
    return text, (min(confs) if confs else 0.0)


def read_page(img, model, debug_path=None):
    mask = ink_mask(img)
    closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))  # chiziqdagi kichik uzilishlarni ulash
    cnts, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    shapes = []
    for c in cnts:
        kind = classify_shape(c)
        if kind:
            text, conf = read_inside(mask, c, model)
            if text:
                x, y, w, h = cv2.boundingRect(c)
                shapes.append({"kind": kind, "text": text, "conf": conf, "box": (x, y, w, h)})

    circles = [s for s in shapes if s["kind"] == "circle"]
    boxes = [s for s in shapes if s["kind"] == "box"]
    results = []
    for c in sorted(circles, key=lambda s: s["box"][1]):
        cx, cy = c["box"][0] + c["box"][2] / 2, c["box"][1] + c["box"][3] / 2
        same_row = [b for b in boxes if abs((b["box"][1] + b["box"][3] / 2) - cy) < 70 and b["box"][0] > cx]
        best = min(same_row, key=lambda b: b["box"][0], default=None)
        results.append({
            "problem": c["text"], "problem_conf": round(c["conf"], 2),
            "answer": best["text"] if best else None, "answer_conf": round(best["conf"], 2) if best else 0.0,
            "circle_xy": (cx, cy),
            "box_xy": (best["box"][0] + best["box"][2] / 2, best["box"][1] + best["box"][3] / 2) if best else None,
        })

    if debug_path:
        vis = img.copy()
        for s in shapes:
            x, y, w, h = s["box"]
            col = (40, 160, 40) if s["kind"] == "box" else (30, 90, 230)
            cv2.rectangle(vis, (x, y), (x + w, y + h), col, 3)
            cv2.putText(vis, f'{s["kind"]}:{s["text"]} ({s["conf"]:.2f})', (x, y - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.7, col, 2)
        cv2.imwrite(debug_path, vis)
    return results


# ---------------------------------------------------------------- sinov

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image")
    ap.add_argument("--photo", action="store_true")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--pages", type=int, default=1)
    ap.add_argument("--out", default="out")
    ap.add_argument("--model", choices=["cnn", "svm"], default="cnn")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    model = train_model(a.model)

    if a.image:
        img = cv2.imread(a.image)
        print(json.dumps(read_page(img, model, os.path.join(a.out, "debug.jpg")), ensure_ascii=False, indent=1))
        return

    n = found = paired = q_ok = a_ok = 0
    near = lambda p, q: p is not None and math.dist(p, q) < 45
    for s in range(a.seed, a.seed + a.pages):
        page, truth, spots = make_page(s)
        if a.photo:
            page, M = photo_effects(page, s)
            warp = lambda p: tuple(cv2.perspectiveTransform(np.float32([[p]]), M)[0, 0])
            spots = [{"q": t["q"], "circle": warp(t["circle"]), "box": warp(t["box"])} for t in spots]
        tag = f"{'photo' if a.photo else 'clean'}_{s}"
        cv2.imwrite(os.path.join(a.out, f"{tag}.jpg"), page)
        res = read_page(page, model, os.path.join(a.out, f"{tag}_debug.jpg"))
        for t in spots:
            n += 1
            r = next((r for r in res if near(r["circle_xy"], t["circle"])), None)
            found += r is not None
            if r is None:
                continue
            paired += near(r["box_xy"], t["box"])
            q_ok += r["problem"] == t["q"]
            a_ok += r["answer"] == str(truth[t["q"]])
    print(f"[{a.model}] {'photo' if a.photo else 'clean'}: {a.pages} sahifa, {n} misol | doira topildi {found/n:.0%} | "
          f"to'g'ri to'rtburchakka bog'landi {paired/n:.0%} | misol raqami o'qildi {q_ok/n:.0%} | javob o'qildi {a_ok/n:.0%}")

if __name__ == "__main__":
    main()
