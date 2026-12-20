"""SmartCheck OMR v2: oddiy daftar suratidan o'ralgan misol raqamlari va javoblarni topish.

Shakl turiga (doira yoki to'rtburchak) qaramaydi. Har bir siyoh bo'lagining markazidan
nurlar otib, uning atrofi o'ralgan-o'ralmaganini tekshiradi. Rolni joylashuv belgilaydi:
chap chetdagi o'ralgan raqam - misol raqami, qatordagi eng o'ngdagisi - javob.

Ishlatish: python3 v2.py rasm.jpg [--out debug.jpg]
"""

import argparse
import json
import math

import cv2
import numpy as np

C = 40  # ichki ishlashda bitta katak = 40px


# ------------------------------------------------------------ 1. tayyorlash

def grid_fft(gray):
    """Katak qadami (px) va katak chiziqlarining burilish burchagini 2D Fourier orqali topadi.

    Burilishga bog'liq emas. Topilmasa (None, 0.0) qaytaradi.
    """
    h, w = gray.shape
    n = 512
    side = min(h, w, 1024)
    crop = gray[(h - side) // 2 : (h + side) // 2, (w - side) // 2 : (w + side) // 2].astype(np.float32)
    crop = cv2.resize(crop, (n, n), interpolation=cv2.INTER_AREA)
    crop -= cv2.GaussianBlur(crop, (0, 0), 8)  # sekin o'zgarishlarni olib tashlash
    crop *= np.outer(np.hanning(n), np.hanning(n))
    mag = np.abs(np.fft.fftshift(np.fft.fft2(crop)))
    yy, xx = np.mgrid[0:n, 0:n] - n // 2
    r = np.hypot(xx, yy)
    # katak qadami asl rasmda 12..150 px -> chastota radiusi
    scale = side / n
    rmin, rmax = n * scale / 150, n * scale / 12
    m = mag.copy()
    m[(r < rmin) | (r > rmax)] = 0
    m[:, :] = np.where(yy >= 0, m, 0)  # spektr simmetrik, yarmi yetadi
    if m.max() <= 0:
        return None, 0.0
    # kuchli cho'qqilar ichidan eng kichik radiuslisi = asosiy qadam (kattaroqlari uning garmonikalari)
    flat = np.argsort(m.ravel())[::-1][:40]
    top = m.ravel()[flat[0]]
    cands = [(r.ravel()[i], i) for i in flat if m.ravel()[i] >= 0.35 * top]
    rad, idx = min(cands)
    py, px = divmod(idx, n)
    ang = math.degrees(math.atan2(py - n // 2, px - n // 2))
    ang = ((ang + 45) % 90) - 45  # eng yaqin o'qqa nisbatan burilish
    return n * scale / rad, ang


def estimate_cell(gray):
    cell, _ = grid_fft(gray)
    if cell is None:  # katak topilmadi (oq varaq yoki chiziqli daftar): sahifa enining ~1/30 qismi
        return gray.shape[1] / 30
    return float(cell)


def find_page(img):
    """Eng katta yorug' to'rtburchakni (daftar sahifasini) topib, to'g'ri burchakli qilib to'g'rilaydi."""
    small_s = 800 / max(img.shape[:2])
    small = cv2.resize(img, None, fx=small_s, fy=small_s, interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    v = cv2.GaussianBlur(hsv[..., 2], (9, 9), 0)
    _, bright = cv2.threshold(v, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bright = cv2.morphologyEx(bright, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    cnts, _ = cv2.findContours(bright, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return img, None
    c = max(cnts, key=cv2.contourArea)
    area_frac = cv2.contourArea(c) / (small.shape[0] * small.shape[1])
    if area_frac > 0.85 or area_frac < 0.15:
        return img, None  # sahifa butun kadrni egallagan yoki topilmadi - o'zgartirmaymiz
    quad = None
    for eps in (0.02, 0.03, 0.05, 0.08):
        ap = cv2.approxPolyDP(cv2.convexHull(c), eps * cv2.arcLength(c, True), True)
        if len(ap) == 4:
            quad = ap.reshape(4, 2).astype(np.float32) / small_s
            break
    if quad is None:
        x, y, w, h = cv2.boundingRect(c)
        return img[int(y / small_s) : int((y + h) / small_s), int(x / small_s) : int((x + w) / small_s)], None
    if not cv2.isContourConvex(quad.astype(np.int32)) or cv2.contourArea(quad) < 0.7 * cv2.contourArea(c) / small_s ** 2:
        return img, None
    s = quad.sum(1); d = np.diff(quad, axis=1).ravel()
    tl, br, tr, bl = quad[np.argmin(s)], quad[np.argmax(s)], quad[np.argmin(d)], quad[np.argmax(d)]
    w = int(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    h = int(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    M = cv2.getPerspectiveTransform(np.float32([tl, tr, br, bl]), np.float32([[0, 0], [w, 0], [w, h], [0, h]]))
    return cv2.warpPerspective(img, M, (w, h)), M


def prepare(img, cell_px=None, max_side=None):
    """cell_px: ishchi rasmda bitta katak necha px bo'lsin (standart C). Global C o'zgartirilmaydi,
    shuning uchun bir vaqtda kelgan so'rovlar bir-biriga xalaqit bermaydi.
    max_side: ishchi rasmning eng uzun tomoni chegarasi (tezlik uchun). Chegaraga yetsa, katak
    cell_px dan kichikroq bo'ladi; haqiqiy ishchi katak = cell * s (qaytgan s bilan).
    """
    cell_px = cell_px or C
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    cell, ang = grid_fft(gray)
    if cell is None:
        cell, ang = gray.shape[1] / 30, 0.0
    R = None
    if abs(ang) > 0.7:  # katak chiziqlari to'g'ri bo'lishi uchun rasmni burib to'g'rilaymiz
        h, w = gray.shape
        R = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1.0)
        img = cv2.warpAffine(img, R, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    s = cell_px / cell
    if max_side and max(img.shape[:2]) * s > max_side:
        s = max_side / max(img.shape[:2])
    work_cell = cell * s
    img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # yorug'likni tekislash
    bg = cv2.medianBlur(cv2.resize(gray, None, fx=0.25, fy=0.25), 21)
    bg = cv2.resize(bg, (gray.shape[1], gray.shape[0]))
    norm = cv2.divide(gray, bg, scale=255)
    # xira suratni tiniqlashtirish (unsharp mask)
    if cv2.Laplacian(norm, cv2.CV_64F).var() < 60:
        norm = cv2.addWeighted(norm, 2.0, cv2.GaussianBlur(norm, (0, 0), 2.0), -1.0, 0)
    # siyoh: eng qorong'i piksellar. Bitta chegara hamma suratga mos kelmaydi, shuning uchun
    # siyoh darajasi (p0.3) va katak darajasi (p8) orasida 3 xil chegara olinadi
    lo, hi = np.percentile(norm, 0.3), np.percentile(norm, 8)
    masks = []
    for frac in (0.35, 0.5, 0.65):
        t = float(np.clip(lo + (hi - lo) * frac, 110, 205))
        masks.append(_clean((norm < t).astype(np.uint8) * 255, img, work_cell))
    return img, masks, cell, R, s


def _clean(ink, img, cell_px=None):
    cell_px = cell_px or C
    # qizil chegara chizig'ini rangidan topib olib tashlash
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    red = cv2.inRange(hsv, (0, 50, 60), (12, 255, 255)) | cv2.inRange(hsv, (160, 50, 60), (180, 255, 255))
    ink[cv2.dilate(red, np.ones((3, 3), np.uint8)) > 0] = 0
    # qolgan uzun to'g'ri chiziqlar (katak, chegara)
    L = int(round(cell_px * 4))
    for k in [(L, 1), (1, L)]:
        ink = cv2.subtract(ink, cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, k)))
    ink = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    # qizil chiziq kesib o'tgan joylardagi kichik uzilishlarni ulash
    ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    return ink


# ------------------------------------------------------------ 2. o'ralganmi?

N_RAYS = 24


def ray_profile(ink, cx, cy, max_r):
    """Har bir nur bo'yicha: ichki siyoh -> bo'shliq -> tashqi siyoh tartibini tekshiradi.

    Qaytaradi: har nur uchun tashqi siyohgacha masofa (yoki None) va ichki siyoh bor-yo'qligi.
    """
    H, W = ink.shape
    out = []
    inner_any = False
    for k in range(N_RAYS):
        a = 2 * math.pi * k / N_RAYS
        dx, dy = math.cos(a), math.sin(a)
        state, inner, hit = "start", False, None
        for r in range(0, int(max_r)):
            x, y = int(round(cx + dx * r)), int(round(cy + dy * r))
            if not (0 <= x < W and 0 <= y < H):
                break
            on = ink[y, x] > 0
            if state == "start":
                if on:
                    state, inner = "inner", True
                elif r > C * 0.55:  # markazda siyoh yo'q va uzoq bo'sh - bu nur ichki yozuvni kesmadi
                    state = "gap"
            elif state == "inner" and not on:
                state = "gap"
            elif state == "gap" and on:
                hit = r
                break
        inner_any |= inner
        out.append(hit if (hit is not None and inner) else (hit if state == "gap" and hit else None))
    return out, inner_any


def enclosure_score(ink, cx, cy):
    hits, inner_any = ray_profile(ink, cx, cy, max_r=C * 1.6)
    if not inner_any:
        return 0.0, None, None
    got = [h for h in hits if h is not None]
    if len(got) < N_RAYS * 0.6:
        return len(got) / N_RAYS, None, None
    # to'rt chorakning har birida urilish bo'lishi kerak (faqat bir tomondagi qavs hisobga olinmaydi)
    for q in range(4):
        sector = hits[q * N_RAYS // 4 : (q + 1) * N_RAYS // 4]
        if sum(h is not None for h in sector) < 2:
            return len(got) / N_RAYS, None, None
    # halqa raqamdan biroz uzoqda bo'lishi kerak ("0" ning o'z chizig'i emas)
    if np.median(got) < C * 0.3:
        return len(got) / N_RAYS, None, None
    pts = [(cx + math.cos(2 * math.pi * k / N_RAYS) * h, cy + math.sin(2 * math.pi * k / N_RAYS) * h)
           for k, h in enumerate(hits) if h is not None]
    xs, ys = zip(*pts)
    # pts: halqaning ichki chetidagi nuqtalar (ichki yozuv maskasi va asl suratdagi ramka shulardan)
    return len(got) / N_RAYS, (min(xs), min(ys), max(xs), max(ys)), pts


def find_enclosures(ink):
    n, lab, st, cen = cv2.connectedComponentsWithStats(ink)
    cands = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 25 or h < C * 0.3 or h > C * 2.6 or w > C * 5:
            continue
        cands.append((x + w / 2, y + h / 2))
    found = []
    for cx, cy in cands:
        score, box, pts = enclosure_score(ink, cx, cy)
        if box and score >= 0.75:
            found.append({"score": score, "box": box, "pts": pts, "seed": (cx, cy)})
    # bir halqaning ichidagi bir nechta topilmani birlashtirish
    found.sort(key=lambda f: -f["score"])
    merged = []
    for f in found:
        fx0, fy0, fx1, fy1 = f["box"]
        fc = ((fx0 + fx1) / 2, (fy0 + fy1) / 2)
        dup = False
        for m in merged:
            x0, y0, x1, y1 = m["box"]
            if x0 - C * 0.3 <= fc[0] <= x1 + C * 0.3 and y0 - C * 0.3 <= fc[1] <= y1 + C * 0.3:
                m["box"] = (min(x0, fx0), min(y0, fy0), max(x1, fx1), max(y1, fy1))
                dup = True
                break
        if not dup:
            merged.append(dict(f))
    return merged


# ------------------------------------------------------------ 3. rollar

def assign_roles(encl, width):
    for e in encl:
        x0, y0, x1, y1 = e["box"]
        e["cx"], e["cy"] = (x0 + x1) / 2, (y0 + y1) / 2
    if not encl:
        return []
    min_cx = min(e["cx"] for e in encl)
    left_limit = min(min_cx + C * 2.5, width * 0.45)
    problems = sorted([e for e in encl if e["cx"] < left_limit], key=lambda e: e["cy"])
    others = [e for e in encl if e["cx"] >= left_limit]
    pairs = []
    for i, p in enumerate(problems):
        top = p["cy"] - C * 0.8
        bottom = problems[i + 1]["cy"] - C * 0.8 if i + 1 < len(problems) else 1e9
        zone = [o for o in others if top <= o["cy"] < bottom]
        answer = max(zone, key=lambda o: o["box"][2], default=None)
        for o in zone:
            o["role"] = "answer" if o is answer else "in_work"
        p["role"] = "problem"
        pairs.append((p, answer))
    for o in others:
        o.setdefault("role", "unassigned")
    return pairs


# ------------------------------------------------------------ ishga tushirish

def run(path, out=None):
    return run_img(cv2.imread(path), out)


def run_img(img0, out=None):
    """Sahifani to'g'rilangan va to'g'rilanmagan holda ikkalasida sinab, yaxshirog'ini oladi."""
    return {k: v for k, v in analyze(img0, out).items() if not k.startswith("_")}


def analyze(img0, out=None):
    """run_img bilan bir xil, lekin ichki holatni ham qaytaradi: "_ctx" (Context)."""
    page, M = find_page(img0)
    options = [(img0, None)] + ([(page, M)] if M is not None else [])
    results = [_run_one(pg, m, None) for pg, m in options]
    score = lambda r: (sum(p["answer_xy"] is not None for p in r["pairs"]), len(r["pairs"]))
    best = max(range(len(results)), key=lambda i: score(results[i]))
    if out:
        _run_one(*options[best], out)
    return results[best]


class Context:
    """Bitta ishga tushirishning ichki holati: ishchi rasm, siyoh maskalari va
    ishchi koordinatalarni asl suratga qaytaruvchi o'girish."""

    def __init__(self, img, masks, encl, pairs, scl, R, M):
        self.img, self.masks, self.encl, self.pairs = img, masks, encl, pairs
        self.scl = scl
        self.Rinv = cv2.invertAffineTransform(R) if R is not None else None
        self.Minv = np.linalg.inv(M) if M is not None else None

    def to_original(self, pts):
        """Ishchi rasmdagi nuqtalar (N,2) -> asl suratdagi nuqtalar (masshtab -> burilish -> sahifa)."""
        p = np.asarray(pts, np.float64).reshape(-1, 2) / self.scl
        if self.Rinv is not None:
            p = p @ self.Rinv[:, :2].T + self.Rinv[:, 2]
        if self.Minv is not None:
            p = cv2.perspectiveTransform(p.reshape(-1, 1, 2), self.Minv).reshape(-1, 2)
        return p


def merge_boxes(found):
    found = sorted(found, key=lambda f: -f["score"])
    merged = []
    for f in found:
        fx0, fy0, fx1, fy1 = f["box"]
        fc = ((fx0 + fx1) / 2, (fy0 + fy1) / 2)
        for m in merged:
            x0, y0, x1, y1 = m["box"]
            if x0 - C * 0.3 <= fc[0] <= x1 + C * 0.3 and y0 - C * 0.3 <= fc[1] <= y1 + C * 0.3:
                m["votes"] += 1
                break
        else:
            merged.append(dict(f, votes=1))
    return merged


def _run_one(page, M, out):
    img, masks, cell, R, scl = prepare(page)
    ink = masks[1]
    encl = merge_boxes([e for mk in masks for e in find_enclosures(mk)])
    pairs = assign_roles(encl, img.shape[1])
    Minv = np.linalg.inv(M) if M is not None else None
    Rinv = cv2.invertAffineTransform(R) if R is not None else None

    def back(box):
        """Topilgan ramka markazini asl suratdagi koordinataga qaytaradi (masshtab -> burilish -> sahifa)."""
        cx, cy = (box[0] + box[2]) / 2 / scl, (box[1] + box[3]) / 2 / scl
        if Rinv is not None:
            cx, cy = Rinv @ np.array([cx, cy, 1.0])
        if Minv is not None:
            cx, cy = cv2.perspectiveTransform(np.float32([[[cx, cy]]]), Minv)[0, 0]
        return [round(float(cx)), round(float(cy))]

    result = {
        "_ctx": Context(img, masks, encl, pairs, scl, R, M),
        "page_found": M is not None,
        "cell_px": round(cell, 1),
        "enclosures": len(encl),
        "pairs": [{"problem_xy": back(p["box"]), "answer_xy": back(a["box"]) if a else None} for p, a in pairs],
    }
    if out:
        vis = img.copy()
        colors = {"problem": (20, 110, 240), "answer": (40, 170, 40), "in_work": (160, 160, 160), "unassigned": (200, 60, 200)}
        for e in encl:
            x0, y0, x1, y1 = [int(v) for v in e["box"]]
            pad = 6
            cv2.rectangle(vis, (x0 - pad, y0 - pad), (x1 + pad, y1 + pad), colors[e["role"]], 4)
        for k, (p, a) in enumerate(pairs, 1):
            cv2.putText(vis, f"#{k}", (int(p["box"][0]) - 10, int(p["box"][1]) - 14), cv2.FONT_HERSHEY_SIMPLEX, 0.9, colors["problem"], 2)
            if a:
                cv2.arrowedLine(vis, (int(p["box"][2]) + 8, int(p["cy"])), (int(a["box"][0]) - 10, int(a["cy"])), colors["answer"], 2, tipLength=0.02)
        cv2.imwrite(out, vis)
        cv2.imwrite(out.replace(".jpg", "_ink.png"), ink)
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--out", default="v2_debug.jpg")
    a = ap.parse_args()
    print(json.dumps(run(a.image, a.out), indent=1))
