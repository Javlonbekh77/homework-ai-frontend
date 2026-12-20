"""Daftar suratidan o'ralgan misol raqamlari va javoblarni o'qish (AI API'siz).

Shakl topish: omr_v2 (sahifa, katak o'lchami va burilish FFT bilan, 3 xil siyoh chegarasi,
24 nurli "o'ralganmi" tekshiruvi, rollar joylashuvdan). Raqam o'qish: CNN (digits.onnx).

Natijadagi barcha koordinatalar asl suratga nisbatan (to'g'rilash va burishdan keyin ham).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

# "dekompressiya bombasi" himoyasi: 40 Mpx dan katta rasmlarni OpenCV o'qimaydi (cv2 importidan oldin)
os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", str(40_000_000))

import cv2  # noqa: E402
import numpy as np  # noqa: E402

from . import omr_v2  # noqa: E402
from .digits import CLASSES, DigitModel, default_model, normalize  # noqa: E402

C = omr_v2.C  # ishchi rasmda bitta katak, px


@dataclass
class Shape:
    role: str  # "problem" | "answer" | "in_work" | "unassigned"
    text: str
    conf: float
    rect: tuple[int, int, int, int]  # x, y, w, h (asl suratda, halqa bilan birga)
    chars: list[np.ndarray] = field(default_factory=list, repr=False)  # har bir belgi kesmasi (siyoh=255)
    char_confs: list[float] = field(default_factory=list)
    outline: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)), repr=False)  # halqa chizig'i, asl suratda (N,2)
    ink: np.ndarray = field(default_factory=lambda: np.zeros((0, 0), np.uint8), repr=False)  # halqasiz ichki yozuv (siyoh=255)
    closed: bool = True  # halqa yopiq topildimi (aks holda soha taxminiy)
    prefix: int = 0  # tashlab yuborilgan "x=" kabi prefiksdagi belgilar soni


@dataclass
class Item:
    problem: Shape
    answer: Shape | None


@dataclass
class PageResult:
    width: int  # asl surat o'lchami
    height: int
    items: list[Item]
    shapes: list[Shape]

    def to_json(self) -> dict:
        def rect(s: Shape | None):
            if s is None:
                return None
            x, y, w, h = s.rect
            return {"x": x / self.width, "y": y / self.height, "w": w / self.width, "h": h / self.height}

        return {
            "width": self.width,
            "height": self.height,
            "items": [
                {
                    "problem": it.problem.text,
                    "problem_conf": round(it.problem.conf, 3),
                    "answer": it.answer.text if it.answer else None,
                    "answer_conf": round(it.answer.conf, 3) if it.answer else 0.0,
                    "answer_char_confs": [round(c, 3) for c in it.answer.char_confs] if it.answer else [],
                    "circle": rect(it.problem),
                    "box": rect(it.answer),
                }
                for it in self.items
            ],
            # hech qaysi misolga bog'lanmagan o'ralgan yozuvlar (tekshiruvchi ko'rishi uchun)
            "orphan_boxes": [
                {"answer": s.text, "conf": round(s.conf, 3), "box": rect(s)} for s in self.shapes if s.role == "unassigned"
            ],
        }


# ------------------------------------------------------------------ o'qish


def inner_region(ink: np.ndarray, pts) -> tuple[np.ndarray, tuple[int, int]] | None:
    """Halqa ichidagi soha: halqa ichidagi bo'sh joy (siyohsiz bog'langan soha) topiladi.

    Halqa yopiq bo'lsa bo'sh joy uning ichki chetida tugaydi; ichidagi raqamlar "orol" bo'lib
    qoladi va qavariq qobiq olinganda sohaga qo'shiladi. Halqadagi mayda uzilishlar siyohni
    biroz yo'g'onlashtirib yopiladi (3..11 px). Nurlar 1.6 katakdan uzoqqa bormaydi, shuning
    uchun keng to'rtburchak qidiruv oynasidan chiqib ketsa, oyna kengaytiriladi.
    Qaytaradi: (oyna o'lchamidagi soha maskasi, oynaning chap-yuqori burchagi) yoki None."""
    pts = np.asarray(pts, np.float64)
    H, W = ink.shape
    for pad in (1.0, 3.0, 6.0):
        found = _inner_region_in(ink, pts, pad * C)
        if found is not None:
            return found
    return None


def _inner_region_in(ink: np.ndarray, pts: np.ndarray, pad: float):
    H, W = ink.shape
    x0, y0 = np.maximum(pts.min(0) - [pad, C], 0).astype(int)
    x1, y1 = np.minimum(pts.max(0) + [pad, C], [W - 1, H - 1]).astype(int)
    m = ink[y0 : y1 + 1, x0 : x1 + 1]
    local = (pts - [x0, y0]).astype(np.int32)
    hull = np.zeros_like(m)
    cv2.fillConvexPoly(hull, cv2.convexHull(local), 255)
    hull_area = max(int((hull > 0).sum()), 1)
    for k in (3, 5, 7, 9, 11):
        mc = cv2.dilate(m, np.ones((k, k), np.uint8))
        n, labels, stats, _ = cv2.connectedComponentsWithStats((mc == 0).astype(np.uint8))
        best, best_area = 0, 0
        for i in range(1, n):
            x, y, w, h, area = stats[i]
            if x == 0 or y == 0 or x + w >= m.shape[1] or y + h >= m.shape[0]:
                continue  # oyna chetiga tegadi: halqa tashqarisi (yoki uzilishdan oqib chiqqan)
            if area > best_area and (hull[labels == i] > 0).any():
                best, best_area = i, area
        # raqamning ichki teshigi ("0", "8") emas, halqaning o'zi: qobiqning katta qismini egallashi kerak
        if not best or best_area < 0.3 * hull_area:
            continue
        # halqaga tegib turgan raqam ichki bo'sh joyni bo'laklarga bo'lib qo'yishi mumkin: shu qatordagi
        # boshqa katta yopiq bo'laklar ham qo'shiladi (raqam teshiklari kichik, ular hisobga olinmaydi),
        # keyin qavariq qobiq olinadi - shunda halqaga tekkan raqam ham ichida qoladi
        by0, by1 = stats[best, 1], stats[best, 1] + stats[best, 3]
        parts = [best]
        for i in range(1, n):
            x, y, w, h, area = stats[i]
            if i == best or area < 0.1 * best_area:
                continue
            if x == 0 or y == 0 or x + w >= m.shape[1] or y + h >= m.shape[0]:
                continue
            if min(by1, y + h) - max(by0, y) > 0.5 * min(h, by1 - by0):
                parts.append(i)
        ys, xs = np.nonzero(np.isin(labels, parts))
        region = np.zeros_like(m)
        cv2.fillConvexPoly(region, cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32)), 255)
        # yo'g'onlashtirish sohani ichkariga surgan edi: halqa chizig'igacha qaytarish
        region = cv2.dilate(region, np.ones((max(1, k - 2), max(1, k - 2)), np.uint8))
        return region, (int(x0), int(y0))
    return None


def open_region(ink: np.ndarray, pts) -> np.ndarray:
    """Halqa yopilmagan bo'lsa: nurlar urilgan nuqtalar va halqaning uzun chiziqlari
    (masalan to'rtburchakning yuqori va pastki tomoni) qobig'i, chiziqlarning o'zisiz.

    Nurlar 1.6 katakdan uzoqqa bormaydi, shuning uchun keng to'rtburchakda faqat o'rtadagi
    tor yo'lak urilgan bo'ladi; uzun tomonlar uni kengligi bo'yicha to'liq qoplaydi."""
    pts = np.asarray(pts, np.float64)
    bw = max(np.ptp(pts[:, 0]), 1.0)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(ink)
    votes: dict[int, int] = {}
    for x, y in np.round(pts).astype(int):
        win = labels[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2]
        for lab in set(win[win > 0].tolist()):
            votes[lab] = votes.get(lab, 0) + 1
    # raqam halqadan tor; halqa chizig'i esa nurlar qamragan kenglikdan kengroq
    sides = [lab for lab, v in votes.items() if v >= 2 and stats[lab, cv2.CC_STAT_WIDTH] >= 0.9 * bw]
    ring = np.isin(labels, sides).astype(np.uint8) * 255 if sides else np.zeros_like(ink)
    hull_pts = [pts.astype(np.int32)]
    if sides:
        ys, xs = np.nonzero(ring)
        hull_pts.append(np.stack([xs, ys], 1).astype(np.int32))
    region = np.zeros_like(ink)
    cv2.fillConvexPoly(region, cv2.convexHull(np.concatenate(hull_pts)), 255)
    region = cv2.erode(region, np.ones((5, 5), np.uint8))
    region[cv2.dilate(ring, np.ones((5, 5), np.uint8)) > 0] = 0
    return region


def region_for(ink: np.ndarray, pts) -> tuple[np.ndarray, int, int, bool]:
    """Halqa ichidagi soha (ishchi rasmda): (maska, x0, y0, halqa yopiqmi)."""
    found = inner_region(ink, pts)
    if found is not None:
        region, (x0, y0) = found
        return region, x0, y0, True
    full = open_region(ink, pts)
    ys, xs = np.nonzero(full)
    if not len(xs):
        return np.zeros((1, 1), np.uint8), 0, 0, False
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    return full[y0:y1, x0:x1], int(x0), int(y0), False




def read_patch(gray: np.ndarray, ctx: omr_v2.Context, region: np.ndarray, x0: int, y0: int) -> tuple[np.ndarray, float]:
    """Sohani asl suratdan uning o'z aniqligida kesib, ichidagi siyohni qaytaradi (siyoh=255).

    Qaytaradi: (siyoh bo'lagi, bitta katakning o'qish bo'lagidagi o'lchami, px).

    Ishchi rasm katak o'lchamiga qarab kichraytirilgan bo'lishi mumkin (ingichka chiziqlar
    yo'qoladi), shuning uchun belgilar asl suratdan olinadi. Ishchi -> asl o'girish
    (masshtab, burilish, perspektiva) kichik bo'lakda affin deb olinadi."""
    h, w = region.shape
    f = float(np.clip(1 / ctx.scl, 1.0, 3.0))  # asl surat aniqligi (ishchi rasmga nisbatan)
    dw, dh = max(1, round(w * f)), max(1, round(h * f))
    src = ctx.to_original(np.float32([[x0, y0], [x0 + w, y0], [x0, y0 + h]])).astype(np.float32)
    A = cv2.getAffineTransform(np.float32([[0, 0], [dw, 0], [0, dh]]), src)  # o'qish bo'lagi -> asl surat
    patch = cv2.warpAffine(gray, A, (dw, dh), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    reg = cv2.resize(region, (dw, dh), interpolation=cv2.INTER_NEAREST)
    # halqa chizig'idan ozgina ichkariroq: aks holda uning qoldiqlari "1" yoki "-" bo'lib o'qiladi
    r = max(1, round(0.08 * C * f))
    reg = cv2.erode(reg, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))) > 0
    inside = patch[reg]
    if inside.size < 20:
        return np.zeros((dh, dw), np.uint8), C * f
    # chegara: qog'oz (ko'pchilik piksellar) va eng qora siyoh o'rtasida. Katak chiziqlari
    # odatda siyohdan ancha och, shuning uchun ular chegaradan o'tmaydi.
    paper, dark = float(np.percentile(inside, 60)), float(np.percentile(inside, 1))
    if paper - dark < 40:  # ichi bo'sh
        return np.zeros((dh, dw), np.uint8), C * f
    ink = ((patch < dark + 0.55 * (paper - dark)) & reg).astype(np.uint8) * 255
    # baribir o'tib qolgan uzun to'g'ri chiziqlar (katak, halqa qoldig'i)
    L = int(C * f * 1.3)
    for k in [(L, 1), (1, L)]:
        ink = cv2.subtract(ink, cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, k)))
    return cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), C * f


def split_chars(content: np.ndarray, unit: float) -> tuple[list[np.ndarray], int]:
    """Siyoh bo'lagidagi belgilar, chapdan o'ngga (bitta raqamning uzilgan bo'laklari birlashtiriladi).

    "x=", "a =" kabi prefiks tashlab yuboriladi: oxirgi "=" va undan oldingi hamma narsa.
    Qaytaradi: (belgilar, tashlangan belgilar soni)."""
    n, labels, stats, _ = cv2.connectedComponentsWithStats(content)
    comps = [(i, *stats[i, :4]) for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 0.005 * unit * unit]
    if not comps:
        return [], 0
    # bitta raqamning uzilgan bo'laklarini birlashtirish (gorizontal ustma-ust tushsa)
    comps.sort(key=lambda c: c[1])
    groups: list[list] = []
    for c in comps:
        _, x, y, w, h = c
        if groups:
            g = groups[-1]
            gx0 = min(k[1] for k in g)
            gx1 = max(k[1] + k[3] for k in g)
            if min(gx1, x + w) - max(gx0, x) > 0.6 * min(w, gx1 - gx0):
                g.append(c)
                continue
        groups.append([c])
    tallest = max(max(k[2] + k[4] for k in g) - min(k[2] for k in g) for g in groups)
    out: list[np.ndarray] = []
    dropped = 0
    for g in groups:
        x0, y0 = min(k[1] for k in g), min(k[2] for k in g)
        x1, y1 = max(k[1] + k[3] for k in g), max(k[2] + k[4] for k in g)
        w, h = x1 - x0, y1 - y0
        if is_equals(g, tallest):  # "=": undan oldingi hammasi (x, y, a ...) prefiks
            dropped += len(out) + 1
            out = []
            continue
        if h < 0.4 * tallest and w < 1.5 * h:  # mayda qoldiq (halqa uchi, nuqta); minus esa yotiq va keng
            continue
        crop = np.isin(labels[y0:y1, x0:x1], [k[0] for k in g]).astype(np.uint8) * 255
        out.append(crop)
    return out, dropped


def is_equals(group: list, tallest: int) -> bool:
    """Ikki (yoki undan ko'p) yotiq ingichka chiziq ustma-ust: "=" belgisi."""
    if len(group) < 2:
        return False
    flat = all(w >= 1.5 * h and h <= 0.3 * tallest for _, _, _, w, h in group)
    gh = max(y + h for _, _, y, _, h in group) - min(y for _, _, y, _, _ in group)
    return flat and gh < 0.8 * tallest


def merge_same_ring(ink: np.ndarray, encl: list[dict]) -> list[dict]:
    """omr_v2 keng halqani (masalan "x=25" yozilgan to'rtburchak) bir nechta bo'lak qilib topishi
    mumkin: har biri ichidagi bitta raqamdan boshlangan. Bir halqa ichidagi bo'laklar birlashtiriladi,
    ramka (box) ichki soha bo'yicha yangilanadi; rollar keyin qayta belgilanadi."""
    items = []
    for e in encl:
        e = {k: v for k, v in e.items() if k != "role"}
        e["region"] = region_for(ink, e["pts"])
        region, x0, y0, _ = e["region"]
        e["area"] = int((region > 0).sum())
        items.append(e)
    items.sort(key=lambda e: -e["area"])
    kept: list[dict] = []
    for e in items:
        cx, cy = np.asarray(e["pts"], np.float64).mean(0)
        host = None
        for k in kept:
            region, x0, y0, closed = k["region"]
            xi, yi = int(cx) - x0, int(cy) - y0
            if closed and 0 <= yi < region.shape[0] and 0 <= xi < region.shape[1] and region[yi, xi]:
                host = k
                break
        if host is None:
            kept.append(e)
        else:
            host["pts"] = list(host["pts"]) + list(e["pts"])
            host["score"] = max(host["score"], e["score"])
    for e in kept:
        region, x0, y0, _ = e["region"]
        ys, xs = np.nonzero(region)
        if len(xs):
            m = 0.15 * C  # halqa chizig'i ichki sohadan biroz tashqarida
            e["box"] = (x0 + xs.min() - m, y0 + ys.min() - m, x0 + xs.max() + m, y0 + ys.max() + m)
    return kept


def outline_of(ctx: omr_v2.Context, region: np.ndarray, x0: int, y0: int) -> np.ndarray:
    """Halqa chizig'i (asl suratda): ichki soha chegarasi halqa o'rtasigacha kengaytirilib,
    ko'pburchak qilib soddalashtiriladi va ishchi rasmdan asl suratga o'giriladi
    (masshtab, burilish va perspektiva hisobga olinadi)."""
    pad = int(C * 0.3)
    m = cv2.copyMakeBorder(region, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(C * 0.2) | 1, int(C * 0.2) | 1)))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cnts:
        return np.zeros((0, 2))
    poly = cv2.approxPolyDP(max(cnts, key=cv2.contourArea), 0.03 * C, True).reshape(-1, 2).astype(np.float64)
    return ctx.to_original(poly + [x0 - pad, y0 - pad])


def recognize(crops: list[np.ndarray], model: DigitModel) -> tuple[str, list[np.ndarray], list[float]]:
    pairs = [(c, v) for c in crops if (v := normalize(c)) is not None]
    if not pairs:
        return "", [], []
    p = model.predict_proba(np.stack([v for _, v in pairs]))
    return "".join(CLASSES[int(i)] for i in p.argmax(1)), [c for c, _ in pairs], [float(m) for m in p.max(1)]


def read_page(image: np.ndarray, model: DigitModel | None = None) -> PageResult:
    """BGR (yoki kulrang) rasmni o'qiydi. Koordinatalar asl suratga nisbatan."""
    model = model or default_model()
    if image.ndim == 2:
        image = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    elif image.shape[2] == 4:
        image = cv2.cvtColor(image, cv2.COLOR_BGRA2BGR)
    ctx: omr_v2.Context = omr_v2.analyze(image)["_ctx"]
    ink = ctx.masks[1]
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    H, W = image.shape[:2]

    encl = merge_same_ring(ink, ctx.encl)
    pairs = omr_v2.assign_roles(encl, ctx.img.shape[1])
    made: dict[int, Shape] = {}

    def shape(e) -> Shape:
        if id(e) in made:
            return made[id(e)]
        region, x0, y0, closed = e["region"]
        patch, unit = read_patch(gray, ctx, region, x0, y0)
        crops, dropped = split_chars(patch, unit)
        text, chars, confs = recognize(crops, model)
        outline = outline_of(ctx, region, x0, y0)
        if not len(outline):
            outline = ctx.to_original(e["pts"])
        lo = np.clip(outline.min(0), 0, [W, H])
        hi = np.clip(outline.max(0), 0, [W, H])
        s = Shape(e.get("role", "unassigned"), text, min(confs, default=0.0),
                  (int(lo[0]), int(lo[1]), int(round(hi[0] - lo[0])), int(round(hi[1] - lo[1]))),
                  chars, confs, outline, patch, closed, dropped)
        made[id(e)] = s
        return s

    items = [Item(shape(p), shape(a) if a else None) for p, a in pairs]
    shapes = [shape(e) for e in encl]
    return PageResult(W, H, items, shapes)


def decode_image(data: bytes) -> np.ndarray | None:
    """JPEG/PNG/WebP baytlarini BGR rasmga."""
    return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
