"""Doirachali test blankini bitta kadrdan o'qish (faqat OpenCV, AI yo'q).

Qadamlar (har biri alohida funksiya va alohida test qilinadi):
  1. find_markers / group_sheets  - ArUco belgilarini topish va to'rttalikka guruhlash
                                    (kadrda bir nechta blank bo'lishi mumkin)
  2. sheet_homography             - belgilar burchaklaridan gomografiya (3 ta belgi ham yetadi)
  3. read_qr                      - QR maydonini to'g'rilab, kattalashtirib o'qish
  4. rectify / flatten_light      - blankni standart rasmga yoyish, yorug'likni tekislash
  5. refine_offsets               - doirachalarni aniq joylashtirish (qog'oz egilishi, siljish)
  6. measure_fills                - har bir doiracha ichidagi bo'yalganlik
  7. decide                       - moslashuvchan chegaralar bilan qaror va ishonch
  8. read_student_number          - jurnal raqami bloki (umumiy blank)
  9. frame_quality                - xiralik, qorong'ilik, juda kichik
Koordinatalar blank maketidan (sheet_layout.py) olinadi, shuning uchun blank qaysi o'lchamda
chop etilgani ahamiyatsiz: faqat 4 ta belgi topilsa bo'ldi.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from functools import cached_property

import cv2
import numpy as np

from . import sheet_layout as SL

RECT_W = 1000  # to'g'rilangan blank eni, px (jismoniy 1.0)
RECT_H = int(round(RECT_W * SL.V1["height"]))
INNER = 0.7  # bo'yalganlik doiracha radiusining shu qismida o'lchanadi (chegara chizig'isiz)
SEARCH = 0.4  # aniq joylashtirish oynasi, radius ulushida

_DICT = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
_PARAMS = cv2.aruco.DetectorParameters()
_PARAMS.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
_PARAMS.adaptiveThreshWinSizeMax = 53
_DETECTOR = cv2.aruco.ArucoDetector(_DICT, _PARAMS)
# Ikkinchi urinish (faqat birinchisi blank topmasa): kichik/xira belgilarga sezgirroq, sekinroq.
_PARAMS2 = cv2.aruco.DetectorParameters()
_PARAMS2.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
_PARAMS2.adaptiveThreshWinSizeMin = 3
_PARAMS2.adaptiveThreshWinSizeMax = 53
_PARAMS2.adaptiveThreshWinSizeStep = 10
_PARAMS2.minMarkerPerimeterRate = 0.015
_PARAMS2.polygonalApproxAccuracyRate = 0.06
_PARAMS2.perspectiveRemovePixelPerCell = 8
_DETECTOR2 = cv2.aruco.ArucoDetector(_DICT, _PARAMS2)
_QR = cv2.QRCodeDetector()
# zaxira dekoder: ba'zi QR naqshlarini oddiy QRCodeDetector o'qiy olmaydi (masalan v2 sinov blanki s04)
_QR2 = cv2.QRCodeDetectorAruco()


# ---------------------------------------------------------------- 1. belgilar

@dataclass
class Marker:
    id: int
    corners: np.ndarray  # (4, 2) kadrda, belgi o'z tartibida (chap-tepa, o'ng-tepa, o'ng-past, chap-past)

    # burchaklar o'zgarmaydi: guruhlashda minglab marta so'raladi, bir marta hisoblanadi
    @cached_property
    def center(self) -> np.ndarray:
        return self.corners.mean(axis=0)

    @cached_property
    def side(self) -> float:
        c = self.corners
        return float(np.mean([np.linalg.norm(c[i] - c[(i + 1) % 4]) for i in range(4)]))


def find_markers(gray: np.ndarray, detector=None, scale: float = 1.0) -> list[Marker]:
    corners, ids, _ = (detector or _DETECTOR).detectMarkers(gray)
    if ids is None:
        return []
    return [Marker(int(i), (c[0] / scale).astype(np.float32)) for c, i in zip(corners, ids.flatten()) if 0 <= int(i) <= 3]


def _merge(a: list[Marker], b: list[Marker]) -> list[Marker]:
    """Ikki urinish natijasini birlashtirish: bir joydagi bir xil ID bitta hisoblanadi."""
    out = list(a)
    for m in b:
        if not any(o.id == m.id and np.linalg.norm(o.center - m.center) < 0.5 * o.side for o in out):
            out.append(m)
    return out


def find_markers_robust(gray: np.ndarray) -> tuple[list[Marker], list]:
    """Tez urinish; blank chiqmasa — sezgir parametrlar, keyin 2x kattalashtirilgan kadr."""
    ms = find_markers(gray)
    groups = group_sheets(ms)
    if groups or len(ms) == 0 and gray.std() < 8:
        return ms, groups
    ms = _merge(ms, find_markers(gray, _DETECTOR2))
    groups = group_sheets(ms)
    if groups:
        return ms, groups
    if max(gray.shape) <= 1600:
        up = cv2.resize(gray, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        ms = _merge(ms, find_markers(up, _DETECTOR, 2.0))
        groups = group_sheets(ms)
    return ms, groups


def _marker_physical_corners(i: int) -> np.ndarray:
    cx, cy = SL.marker_centers_physical()[i]
    h = SL.V1["marker"] / 2
    return np.float32([[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]])


@dataclass
class SheetMarkers:
    markers: dict[int, Marker]

    @property
    def complete(self) -> bool:
        return len(self.markers) == 4


def _fit_error(combo: dict[int, Marker]) -> float:
    """To'plamdagi belgilarning hamma burchaklari bitta tekis blankka qanchalik mos (belgi tomoniga nisbatan)."""
    ids = sorted(combo)
    src = np.concatenate([_marker_physical_corners(i) for i in ids])
    dst = np.concatenate([combo[i].corners for i in ids])
    H, _ = cv2.findHomography(src, dst, 0)
    if H is None or np.linalg.det(H[:2, :2]) <= 0:
        return 1e9
    proj = cv2.perspectiveTransform(src[None], H)[0]
    side = float(np.mean([combo[i].side for i in ids]))
    return float(np.sqrt(((proj - dst) ** 2).sum(1)).mean() / max(side, 1e-6))


MAX_FIT_ERR = 0.12
_CENTERS = np.float32(SL.marker_centers_physical())


def _plausible(a: Marker, b: Marker) -> bool:
    """Ikki belgi bitta blankda bo'lishi mumkinmi: o'lchami yaqin, orasidagi masofa (belgi tomoni
    birligida) maketdagiga perspektiva chegarasida mos."""
    sa, sb = a.side, b.side
    if max(sa, sb) > 2.5 * min(sa, sb):
        return False
    expected = float(np.linalg.norm(_CENTERS[a.id] - _CENTERS[b.id])) / SL.V1["marker"]
    got = float(np.linalg.norm(a.center - b.center)) / ((sa + sb) / 2)
    return expected * 0.4 < got < expected * 2.5


def _plausible_combos(options: list[list]):
    """ID 0..3 bo'yicha bittadan (yoki None) tanlov; har bir yangi belgi oldingilari bilan mos bo'lishi shart."""
    def rec(k: int, chosen: dict[int, Marker]):
        if k == 4:
            if len(chosen) >= 3:
                yield dict(chosen)
            return
        for m in options[k]:
            if m is None:
                if len(chosen) + (3 - k) >= 3:
                    yield from rec(k + 1, chosen)
                continue
            if all(_plausible(m, o) for o in chosen.values()):
                chosen[k] = m
                yield from rec(k + 1, chosen)
                del chosen[k]
    yield from rec(0, {})


def group_sheets(markers: list[Marker]) -> list[SheetMarkers]:
    """Belgilarni blanklarga ajratish: har bir ID'dan bittadan (yoki bitta yetishmasa ham) olingan
    hamma to'plamlar ko'rib chiqiladi; 12-16 ta burchak bitta tekislikka mos kelsa, bu bitta blank.
    Eng yaxshi to'plam olinadi, uning belgilari chiqariladi va takrorlanadi (bir varaqda 2-4 blank)."""
    left = list(markers)
    groups: list[SheetMarkers] = []
    fit_cache: dict[tuple, float] = {}  # bir xil to'plam keyingi aylanishda qayta hisoblanmaydi
    while True:
        by_id = {k: [m for m in left if m.id == k] for k in range(4)}
        if sum(1 for k in range(4) if by_id[k]) < 3:
            break
        best, best_key = None, None
        # avval faqat to'liq (4 belgili) to'plamlar: ular doim 3 belgilidan ustun (kalit -len), shuning
        # uchun mos to'liq to'plam topilsa 3 belgililarni sinash shart emas (natija o'sha, tezroq)
        for full in (True, False):
            options = [by_id[k] if full else by_id[k] + [None] for k in range(4)]
            if full and not all(options):
                continue
            for combo in _plausible_combos(options):
                key_ids = tuple(sorted((k, id(m)) for k, m in combo.items()))
                err = fit_cache.get(key_ids)
                if err is None:
                    err = fit_cache[key_ids] = _fit_error(combo)
                if err > MAX_FIT_ERR:
                    continue
                key = (-len(combo), err)
                if best_key is None or key < best_key:
                    best, best_key = combo, key
            if best is not None:
                break
        if best is None:
            break
        groups.append(SheetMarkers(best))
        chosen = {id(m) for m in best.values()}
        left = [m for m in left if id(m) not in chosen]
    return groups


# ---------------------------------------------------------------- 2. gomografiya

def sheet_homography(sm: SheetMarkers) -> np.ndarray | None:
    """Jismoniy (blank eni = 1) -> kadr. Har bir belgining 4 burchagi ishlatiladi (12-16 nuqta)."""
    if len(sm.markers) < 3:
        return None
    src = np.concatenate([_marker_physical_corners(i) for i in sorted(sm.markers)])
    dst = np.concatenate([sm.markers[i].corners for i in sorted(sm.markers)])
    H, _ = cv2.findHomography(src, dst, 0)
    return H


def phys_to_frame(H: np.ndarray, pts: np.ndarray) -> np.ndarray:
    return cv2.perspectiveTransform(np.float32(pts).reshape(-1, 1, 2), H).reshape(-1, 2)


def norm_to_phys(l: SL.SheetLayout, u: np.ndarray, v: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return l.m + u * l.dx, l.m + v * l.dy


# ---------------------------------------------------------------- 3. QR

def parse_meta(text: str) -> dict | None:
    try:
        m = json.loads(text)
        SL.validate_meta(m["v"], m["q"], m["o"], m["var"], m["id"])
        if not isinstance(m.get("t"), str):
            return None
        return {"v": m["v"], "t": m["t"], "q": m["q"], "o": m["o"], "var": m["var"], "s": m.get("s"), "id": m["id"]}
    except (ValueError, KeyError, TypeError, SL.LayoutError):
        return None


def read_qr(gray: np.ndarray, H: np.ndarray, deadline: float | None = None) -> dict | None:
    """QR maydoni maketda doim bir joyda (versiyaga bog'liq emas): uni 4 xil usulda o'qishga urinamiz."""
    q = {"x": SL.V1["contentRight"] - SL.V1["qrSize"], "y": SL.V1["headerTop"], "s": SL.V1["qrSize"]}
    pad = q["s"] * 0.08
    box = np.float32([[q["x"] - pad, q["y"] - pad], [q["x"] + q["s"] + pad, q["y"] - pad], [q["x"] + q["s"] + pad, q["y"] + q["s"] + pad], [q["x"] - pad, q["y"] + q["s"] + pad]])
    src = phys_to_frame(H, box)
    side = float(np.linalg.norm(src[1] - src[0]))
    for size in (360, 520):
        if deadline is not None and size > 360 and time.perf_counter() > deadline:
            break
        M = cv2.getPerspectiveTransform(src, np.float32([[0, 0], [size, 0], [size, size], [0, size]]))
        crop = cv2.warpPerspective(gray, M, (size, size), flags=cv2.INTER_CUBIC, borderValue=255)
        variants = [crop]
        if side < size * 0.6:
            variants.append(cv2.threshold(cv2.GaussianBlur(crop, (0, 0), 1.2), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1])
        for img in variants:
            for det in (_QR, _QR2):
                if det is _QR2 and size > 360:
                    continue
                try:
                    text, *_ = det.detectAndDecode(img)
                except cv2.error:
                    text = ""
                if text:
                    meta = parse_meta(text)
                    if meta:
                        return meta
    if deadline is not None and time.perf_counter() > deadline:
        return None  # kadr vaqti tugadi: skaner oldingi kadrdagi maketni ishlatadi
    return _read_qr_grid(gray, H, q)


QR_BUDGET_S = 0.08  # bir kadrda QR'ga ketadigan vaqt chegarasi (qolgani doirachalar uchun)
QR_MARGIN = 2  # drawing.ts: qrOps margin (modul)
QR_SIZES = (33, 29)  # v4 (odatdagi meta, ECC L), v3 (qisqa meta)


def _read_qr_grid(gray: np.ndarray, H: np.ndarray, q: dict) -> dict | None:
    """Kichik/xira QR: joyi aniq ma'lum, shuning uchun har bir modul markazini gomografiya bilan
    o'lchab, toza (qora-oq) QR rasmini qayta chizamiz va uni dekodlaymiz."""
    K = 7  # modul ichidagi namunalar to'ri
    for n in QR_SIZES:
        total = n + 2 * QR_MARGIN
        cell = q["s"] / total
        side = total * K
        dst = np.float32([[0, 0], [side, 0], [side, side], [0, side]])
        src = phys_to_frame(H, np.float32([[q["x"], q["y"]], [q["x"] + q["s"], q["y"]], [q["x"] + q["s"], q["y"] + q["s"]], [q["x"], q["y"] + q["s"]]]))
        M = cv2.getPerspectiveTransform(src, dst)
        crop = cv2.warpPerspective(gray, M, (side, side), flags=cv2.INTER_LINEAR, borderValue=255).astype(np.float32)
        # yorug'lik notekisligini olib tashlash
        bg = cv2.GaussianBlur(cv2.dilate(crop, np.ones((K * 3, K * 3), np.uint8)), (0, 0), K * 2)
        crop = crop / np.maximum(bg, 1.0)
        cells = crop.reshape(total, K, total, K)[:, 2 : K - 2, :, 2 : K - 2].mean(axis=(1, 3))
        inner = cells[QR_MARGIN : QR_MARGIN + n, QR_MARGIN : QR_MARGIN + n]
        u8 = np.clip(inner * 255, 0, 255).astype(np.uint8)
        t, _ = cv2.threshold(u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        for shift in (0, 10):
            bits = (u8 > t + shift).astype(np.uint8) * 255
            clean = np.full((n + 8, n + 8), 255, np.uint8)
            clean[4 : 4 + n, 4 : 4 + n] = bits
            big = cv2.resize(clean, None, fx=8, fy=8, interpolation=cv2.INTER_NEAREST)
            try:
                text, *_ = _QR.detectAndDecode(big)
            except cv2.error:
                text = ""
            if text:
                meta = parse_meta(text)
                if meta:
                    return meta
    return None


# ---------------------------------------------------------------- 4. to'g'rilash va yorug'lik

def rectify(gray: np.ndarray, H: np.ndarray) -> np.ndarray:
    S = np.float64([[RECT_W, 0, 0], [0, RECT_W, 0], [0, 0, 1]])
    return cv2.warpPerspective(gray, S @ np.linalg.inv(H), (RECT_W, RECT_H), flags=cv2.INTER_LINEAR, borderValue=255)


def flatten_light(rect: np.ndarray) -> np.ndarray:
    """Fon (qog'oz) yorug'ligini katta blur bilan topib, unga bo'lish: soyadagi va yorug'dagi
    doirachalar bir xil baholanadi. Natija: 0 = qog'oz, 1 = to'liq qora."""
    small = cv2.resize(rect, (RECT_W // 4, RECT_H // 4), interpolation=cv2.INTER_AREA)
    bg = cv2.morphologyEx(small, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    bg = cv2.GaussianBlur(bg, (0, 0), 6)
    bg = cv2.resize(bg, (RECT_W, RECT_H), interpolation=cv2.INTER_LINEAR).astype(np.float32)
    dark = 1.0 - rect.astype(np.float32) / np.maximum(bg, 30.0)
    return np.clip(dark, 0.0, 1.0)


# ---------------------------------------------------------------- 5-6. joylashtirish va bo'yalganlik

@dataclass
class Bubbles:
    """To'g'rilangan rasmdagi doirachalar (px)."""
    xy: np.ndarray  # (n, 2)
    r: np.ndarray  # (n,)
    group: np.ndarray  # (n,) qaysi savol / raqam joyi
    label: list[str]


def layout_bubbles(l: SL.SheetLayout) -> tuple[Bubbles, Bubbles]:
    def make(items, key):
        if not items:
            return Bubbles(np.zeros((0, 2), np.float32), np.zeros(0, np.float32), np.zeros(0, int), [])
        u = np.array([b.cx for b in items])
        v = np.array([b.cy for b in items])
        x, y = norm_to_phys(l, u, v)
        return Bubbles(np.stack([x, y], 1) * RECT_W, np.array([b.r * l.dx for b in items]) * RECT_W, np.array([key(b) for b in items]), [getattr(b, "option", None) or str(b.digit) for b in items])

    return make(l.bubbles, lambda b: b.question), make(l.idBubbles, lambda b: 0 if b.place == "tens" else 1)


def _disk_offsets(r: float, frac: float) -> np.ndarray:
    rr = max(1, int(np.ceil(r * frac)))
    ys, xs = np.mgrid[-rr : rr + 1, -rr : rr + 1]
    keep = xs**2 + ys**2 <= (r * frac) ** 2
    return np.stack([xs[keep], ys[keep]], 1)


def _ring_offsets(r: float, n: int = 48) -> np.ndarray:
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([np.cos(a) * r, np.sin(a) * r], 1)


def _sample(img: np.ndarray, pts: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    x = np.clip(np.rint(pts[..., 0]), 0, w - 1).astype(np.intp)
    y = np.clip(np.rint(pts[..., 1]), 0, h - 1).astype(np.intp)
    # tekis indeks: 2 o'lchovli "fancy" indeksdan tezroq, natija bir xil
    return img.reshape(h * w, *img.shape[2:])[y * w + x]


def _inner_pixels(dark: np.ndarray, b: Bubbles, offset: np.ndarray | None = None) -> np.ndarray:
    """(n, k): har bir doiracha ichki diskidagi (radiusning 70%) piksellar qoraligi."""
    xy = b.xy + (offset if offset is not None else 0)
    disk = _disk_offsets(float(np.median(b.r)), INNER)
    return _sample(dark, xy[:, None, :] + disk[None, :, :])


def raw_fills(dark: np.ndarray, b: Bubbles, offset: np.ndarray | None = None) -> np.ndarray:
    """Har bir doiracha ichki diskidagi o'rtacha qoralik."""
    if len(b.r) == 0:
        return np.zeros(0)
    return _inner_pixels(dark, b, offset).mean(axis=1)


def coverage_fills(pix: np.ndarray) -> tuple[np.ndarray, float]:
    """Doirachaning qancha qismi siyoh bilan qoplangan (0..1). Siyoh chegarasi blankning o'zidan:
    aniq bo'yalgan doirachalardagi siyoh qoraligi va bo'sh doirachalar orasining o'rtasi. Shunda qalam
    (och) va ruchka (to'q) bir xil baholanadi, yarim bo'yalgan doiracha esa ~50% chiqadi."""
    mean = pix.mean(axis=1)
    lv = fill_levels(mean)
    norm = (mean - lv.empty) / max(1e-6, lv.full - lv.empty)
    empty_px = float(np.median(pix[norm < 0.25])) if (norm < 0.25).any() else 0.03
    if lv.reliable and (norm > 0.75).any():
        ink = float(np.percentile(pix[norm > 0.75], 60))
    else:
        ink = 0.6
    t = float(np.clip(empty_px + 0.5 * (ink - empty_px), 0.16, 0.5))
    return (pix > t).mean(axis=1), t


def refine_offsets(dark: np.ndarray, b: Bubbles) -> np.ndarray:
    """Har bir doiracha atrofida (radiusning ~40%) chop etilgan konturi eng mos keladigan siljishni
    qidiradi. Bo'yalgan doirachalarda kontur ko'rinmaydi, shuning uchun siljish qatordagi (savol)
    bo'yalmagan qo'shnilardan, ular ham bo'lmasa butun blank medianasidan olinadi."""
    n = len(b.r)
    if n == 0:
        return np.zeros((0, 2))
    # o'lchami har xil doirachalar (v2: jurnal raqami javoblardan kichik) alohida qidiriladi —
    # aks holda kontur namunasi noto'g'ri o'lchamda bo'lib, qo'shni doirachaga "sakrab" ketadi
    sizes = np.round(np.log(np.maximum(b.r, 1e-6)) / np.log(1.15))
    if len(np.unique(sizes)) > 1:
        result = np.zeros((n, 2))
        for sz in np.unique(sizes):
            idx = np.where(sizes == sz)[0]
            result[idx] = _refine_same_size(dark, Bubbles(b.xy[idx], b.r[idx], b.group[idx], [b.label[i] for i in idx]))
        return result
    return _refine_same_size(dark, b)


def _refine_same_size(dark: np.ndarray, b: Bubbles) -> np.ndarray:
    n = len(b.r)
    r = float(np.median(b.r))
    ring = _ring_offsets(r)
    inner = _ring_offsets(r * 0.55, 24)
    outer = _ring_offsets(r * 1.45, 48)
    step = max(1.0, r * 0.1)
    span = np.arange(-SEARCH * r, SEARCH * r + 1e-6, step)
    shifts = np.array([(dx, dy) for dy in span for dx in span])
    # (n, s, k) namunalar
    base = b.xy[:, None, None, :] + shifts[None, :, None, :]
    ring_v = _sample(dark, base + ring[None, None]).mean(axis=2)
    in_v = _sample(dark, base + inner[None, None]).mean(axis=2)
    out_v = _sample(dark, base + outer[None, None]).mean(axis=2)
    score = ring_v - 0.5 * (in_v + out_v)
    best = score.argmax(axis=1)
    off = shifts[best]
    contrast = score[np.arange(n), best]
    filled = raw_fills(dark, b) > 0.35
    good = (~filled) & (contrast > 0.12)
    result = np.zeros((n, 2))
    global_med = np.median(off[good], axis=0) if good.any() else np.zeros(2)
    for g in np.unique(b.group):
        idx = np.where(b.group == g)[0]
        gi = idx[good[idx]]
        med = np.median(off[gi], axis=0) if len(gi) else global_med
        result[idx] = med
        # o'zining konturi aniq topilgan bo'yalmagan doiracha o'z siljishini oladi
        result[gi] = off[gi]
    return result


# ---------------------------------------------------------------- 7. qaror

@dataclass
class Levels:
    empty: float  # bo'sh doiracha qoraligi (harf bilan)
    full: float  # to'liq bo'yalgan doiracha qoraligi
    reliable: bool


def fill_levels(raw: np.ndarray) -> Levels:
    """Blankdagi barcha doirachalar ikki guruh hosil qiladi (bo'sh va bo'yalgan): chegaralar shu
    taqsimotdan topiladi, qotirilmaydi. Bo'yalgan doiracha bo'lmasa ham ishlaydi."""
    v = np.sort(raw)
    empty = float(np.percentile(v, 25)) if len(v) else 0.0
    # bo'sh doirachalar tarqoqligi (pastki yarim, mediana atrofida)
    low = v[: max(1, len(v) // 2)]
    spread = float(np.median(np.abs(low - np.median(low)))) * 1.4826 + 0.01
    hi = v[v > empty + max(0.18, 6 * spread)]
    if len(hi) >= 1:
        full = float(np.median(hi[hi >= np.percentile(hi, 30)]))
        full = max(full, empty + 0.25)
        return Levels(empty, full, True)
    # bo'yalgan doiracha yo'q: odatiy qalam/ruchka darajasi taxmin qilinadi
    return Levels(empty, empty + 0.45, False)


@dataclass
class Answer:
    q: int
    choice: str | None
    status: str  # single | blank | multiple | unclear
    conf: float
    fills: list[float]
    marked: list[str] = field(default_factory=list)


T_ON = 0.80  # bo'yalgan deb hisoblash (qoplangan ulush, normallashtirilgan)
T_OFF = 0.12  # bo'sh deb hisoblash


def decide(fills: np.ndarray, letters: list[str], q: int) -> Answer:
    order = np.argsort(-fills)
    d1 = float(fills[order[0]])
    d2 = float(fills[order[1]]) if len(fills) > 1 else 0.0
    on = [letters[i] for i in range(len(fills)) if fills[i] >= T_ON]
    rounded = [round(float(f), 3) for f in fills]
    if len(on) >= 2:
        conf = min(1.0, (float(np.sort(fills)[-2]) - T_ON) / (1 - T_ON) * 0.5 + 0.5)
        return Answer(q, None, "multiple", round(conf, 3), rounded, on)
    if d1 < T_OFF:
        conf = min(1.0, 0.5 + (T_OFF - d1) / T_OFF * 0.5)
        return Answer(q, None, "blank", round(conf, 3), rounded, [])
    if d1 >= T_ON and d2 <= T_OFF:
        # ishonch: qaror chegaradan qanchalik uzoq
        m = min((d1 - T_ON) / (1 - T_ON + 1e-6), (T_OFF - d2) / T_OFF)
        conf = 0.6 + 0.4 * max(0.0, min(1.0, m * 2))
        return Answer(q, letters[order[0]], "single", round(conf, 3), rounded, [letters[order[0]]])
    marked = [letters[i] for i in range(len(fills)) if fills[i] > T_OFF]
    return Answer(q, None, "unclear", round(1 - min(abs(d1 - T_ON), abs(d1 - T_OFF)) * 2, 3), rounded, marked)


def normalize(raw: np.ndarray, lv: Levels) -> np.ndarray:
    return np.clip((raw - lv.empty) / max(1e-6, lv.full - lv.empty), 0.0, 1.5)


# ---------------------------------------------------------------- 8. jurnal raqami

ID_ON = 0.6  # jurnal raqami qatori uchun "bo'yalgan" chegarasi (qatorda faqat bitta belgi bo'ladi)


def read_student_number(fills: np.ndarray) -> tuple[int | None, float, str]:
    """fills: (20,) normallashtirilgan; 0..9 o'nliklar, 10..19 birliklar."""
    if len(fills) != 20:
        return None, 0.0, "none"
    digits, confs = [], []
    for row in (fills[:10], fills[10:]):
        # qatorda 10 ta doiracha, faqat bittasi bo'yaladi: medianasi = shu qatorning bo'sh foni.
        # v2'da raqam doirachalari javoblardan kichik, ichidagi raqam izi qalamda ~0.15-0.2 bo'lib qoladi.
        base = float(np.median(row))
        if 0.0 < base < 0.5:
            row = np.clip((row - base) / (1.0 - base), 0.0, 1.5)
        a = decide(row, [str(d) for d in range(10)], 0)
        if a.status == "unclear":
            # 10 tadan bittasi: yagona aniq ajralgan belgi (qolganlari bo'sh) yetarli
            srt = np.sort(row)
            if srt[-1] >= ID_ON and srt[-2] <= T_OFF:
                i = int(np.argmax(row))
                a = Answer(0, str(i), "single", round(0.6 * float(srt[-1]), 3), a.fills, [str(i)])
        if a.status != "single":
            return None, 0.0, a.status
        digits.append(int(a.choice))
        confs.append(a.conf)
    n = digits[0] * 10 + digits[1]
    return (n if n > 0 else None), float(min(confs)), "single" if n > 0 else "blank"


# ---------------------------------------------------------------- 9. sifat

def frame_quality(gray: np.ndarray, bubble_px: float | None) -> dict:
    small = cv2.resize(gray, (min(640, gray.shape[1]), int(gray.shape[0] * min(640, gray.shape[1]) / gray.shape[1])))
    lap = float(cv2.Laplacian(small, cv2.CV_64F).var())
    mean = float(small.mean())
    return {
        "blur": lap < 25.0,
        "dark": mean < 60.0,
        "too_small": bubble_px is not None and bubble_px < 10.0,
        "lap_var": round(lap, 1),
        "brightness": round(mean, 1),
    }


# ---------------------------------------------------------------- asosiy

def _to_gray(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img


def sheet_skew(corners: np.ndarray) -> float:
    """Blank kameraga qanchalik qiya: qarama-qarshi tomonlar uzunligi nisbati - 1 (0 = to'g'ri qaralgan).
    0.15 dan katta bo'lsa, skaner "telefonni blankka parallel tuting" deydi."""
    c = np.asarray(corners, np.float64)
    L = lambda a, b: float(np.linalg.norm(c[a] - c[b]))  # noqa: E731
    top, right, bottom, left = L(0, 1), L(1, 2), L(2, 3), L(3, 0)
    r = max(max(top, bottom) / max(min(top, bottom), 1e-6), max(left, right) / max(min(left, right), 1e-6))
    return round(r - 1.0, 3)


def read_sheet_region(gray: np.ndarray, sm: SheetMarkers, meta_hint: dict | None = None, deadline: float | None = None) -> dict | None:
    H = sheet_homography(sm)
    if H is None:
        return None
    h, w = gray.shape[:2]
    meta = read_qr(gray, H, deadline)
    qr_ok = meta is not None
    if meta is None:
        meta = meta_hint
    corners = phys_to_frame(H, np.float32(SL.marker_centers_physical()))
    out = {
        "meta": meta,
        "qr": qr_ok,
        "corners": [[round(float(x) / w, 4), round(float(y) / h, 4)] for x, y in corners],
        "markers": len(sm.markers),
        "skew": sheet_skew(corners),
        "student_number": None,
        "answers": [],
    }
    if meta is None:
        out["status"] = "no_qr"
        return out
    l = SL.sheet_layout(meta["v"], meta["q"], meta["o"], meta["var"], meta["id"])
    rect = rectify(gray, H)
    dark = flatten_light(rect)
    ans, ids = layout_bubbles(l)
    allb = Bubbles(np.concatenate([ans.xy, ids.xy]), np.concatenate([ans.r, ids.r]), np.concatenate([ans.group, ids.group + 1000]), ans.label + ids.label)
    off = refine_offsets(dark, allb)
    cov, ink_t = coverage_fills(_inner_pixels(dark, allb, off))
    lv = fill_levels(cov)
    norm = normalize(cov, lv)
    na = len(ans.r)
    # doirachalar kadrda (asl koordinata, 0..1)
    phys_xy = (allb.xy + off) / RECT_W
    frame_xy = phys_to_frame(H, phys_xy)
    px_per_phys = float(np.linalg.norm(corners[1] - corners[0])) / l.dx
    out["bubble_px"] = round(2 * float(np.median(ans.r)) / RECT_W * px_per_phys, 1)
    out["levels"] = {"empty": round(lv.empty, 3), "full": round(lv.full, 3), "reliable": lv.reliable, "ink_threshold": round(ink_t, 3)}
    letters_by_q: dict[int, list[int]] = {}
    for i in range(na):
        letters_by_q.setdefault(int(ans.group[i]), []).append(i)
    for q, idx in sorted(letters_by_q.items()):
        a = decide(norm[idx], [ans.label[i] for i in idx], q)
        if not lv.reliable and a.status == "single":
            a.conf = round(min(a.conf, 0.7), 3)
        c = frame_xy[idx[0]] if a.choice is None else frame_xy[idx[[ans.label[i] for i in idx].index(a.choice)]]
        out["answers"].append(
            {
                "q": q,
                "choice": a.choice,
                "status": a.status,
                "conf": a.conf,
                "fills": [round(float(f), 2) for f in norm[idx]],
                "marked": a.marked,
                "center": [round(float(c[0]) / w, 4), round(float(c[1]) / h, 4)],
                "bubbles": [[round(float(p[0]) / w, 4), round(float(p[1]) / h, 4)] for p in frame_xy[idx]],
            }
        )
    if meta["id"] == 1:
        n, conf, st = read_student_number(norm[na:])
        out["student_number"] = n
        out["student_number_conf"] = round(conf, 3)
        out["student_number_status"] = st
    out["radius"] = round(float(np.median(ans.r)) / RECT_W * px_per_phys / max(w, h), 4)
    out["status"] = "ok"
    return out


def read_frame(img: np.ndarray, meta_hint: dict | None = None) -> dict:
    """Bitta kadr -> spetsifikatsiyadagi JSON. meta_hint: oldingi kadrdan ma'lum maket (QR o'qilmasa)."""
    t0 = time.perf_counter()
    gray = _to_gray(img)
    markers, groups = find_markers_robust(gray)
    sheets = []
    for sm in groups:
        r = read_sheet_region(gray, sm, meta_hint, t0 + QR_BUDGET_S)
        if r is not None:
            sheets.append(r)
    bubble_px = min((s["bubble_px"] for s in sheets if "bubble_px" in s), default=None)
    if bubble_px is None and markers:
        # blank yig'ilmadi, lekin belgilar bor: doiracha belgining yarmidan katta bo'lmaydi
        bubble_px = float(np.median([m.side for m in markers])) * 0.5
    quality = frame_quality(gray, bubble_px)
    quality["markers"] = len(markers)
    quality["no_markers"] = len(markers) == 0
    return {"sheets": sheets, "quality": quality, "ms": round((time.perf_counter() - t0) * 1000, 1)}
