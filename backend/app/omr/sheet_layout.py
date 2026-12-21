"""Test blankining YAGONA maket spetsifikatsiyasi (v1).

Bu fayl web/src/features/omr-sheet/layout.ts bilan qatorma-qator bir xil. Ikkalasini birga
o'zgartiring; tests/test_sheet_layout.py ikkala natijani solishtiradi.

Koordinatalar:
  - jismoniy: blank eni = 1, bo'yi = sqrt(2) (har doim portret);
  - normal: chap-tepa belgi markazi = (0, 0), o'ng-past belgi markazi = (1, 1);
  - r: normal tizimda gorizontal birlikda.

Maketni o'zgartirish kerak bo'lsa, v1 ni o'zgartirmang: yangi versiya qo'shing.
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, field

LAYOUT_VERSIONS = (1, 2)
CURRENT_VERSION = 2
Q_MIN, Q_MAX = 5, 50
O_MIN, O_MAX = 2, 5
VAR_MAX = 4
OPTION_LETTERS = ("A", "B", "C", "D", "E")
MIN_BUBBLE_MM = 4

V1 = dict(
    width=1.0,
    height=math.sqrt(2),
    quiet=0.03,
    marker=0.07,
    contentLeft=0.06,
    contentRight=0.94,
    headerTop=0.115,
    qrSize=0.165,
    titleY=0.15,
    nameY=0.205,
    dividerY=0.285,
    idRowsY=(0.335, 0.39),
    idFirstX=0.3,
    idPitch=0.062,
    idR=0.02,
    answersTopWithId=0.435,
    answersTop=0.31,
    answersBottomGap=0.175,
    instructionGap=0.135,
    numberWidth=0.07,
    columnPad=0.02,
    maxRowPitch=0.075,
    maxR=0.02,
    rowFactor=0.36,
    pitchFactor=0.36,
)

# v2 — ixcham maket (layout.ts dagi V2 bilan bir xil); QR va belgilar joyi v1 bilan bir xil
V2 = dict(
    width=1.0,
    height=math.sqrt(2),
    quiet=0.03,
    marker=0.07,
    contentLeft=0.06,
    contentRight=0.94,
    headerTop=0.115,
    qrSize=0.165,
    titleY=0.148,
    nameY=0.192,
    dividerY=0.3,
    idRowsY=(0.226, 0.272),
    idFirstX=0.2,
    idPitch=0.054,
    idR=0.02,
    answersTopWithId=0.312,
    answersTop=0.312,
    answersBottomGap=0.115,
    instructionGap=0.065,
    numberWidth=0.055,
    columnPad=0.012,
    maxRowPitch=0.09,
    maxR=0.028,
    rowFactor=0.37,
    pitchFactor=0.38,
)
LAYOUTS = {1: V1, 2: V2}

# ArUco DICT_4X4_50, ID 0-3 (chap-tepa, o'ng-tepa, o'ng-past, chap-past). Ichki 4x4 bitlar, 1 = oq.
# web/src/features/omr-sheet/aruco.ts bilan bir xil (testda cv2.aruco bilan tekshiriladi).
ARUCO_BITS = {
    0: ((1, 0, 1, 1), (0, 1, 0, 1), (0, 0, 1, 1), (0, 0, 1, 0)),
    1: ((0, 0, 0, 0), (1, 1, 1, 1), (1, 0, 0, 1), (1, 0, 1, 0)),
    2: ((0, 0, 1, 1), (0, 0, 1, 1), (0, 0, 1, 0), (1, 1, 0, 1)),
    3: ((1, 0, 0, 1), (1, 0, 0, 1), (0, 1, 0, 0), (0, 1, 1, 0)),
}


class LayoutError(ValueError):
    pass


def q6(x: float) -> float:
    """JS Math.round(x * 1e6) / 1e6 bilan aynan bir xil."""
    return math.floor(x * 1e6 + 0.5) / 1e6


def _js_min(*xs: float) -> float:
    return min(xs)


@dataclass
class Bubble:
    question: int
    option: str
    cx: float
    cy: float
    r: float


@dataclass
class IdBubble:
    place: str  # "tens" | "units"
    digit: int
    cx: float
    cy: float
    r: float


@dataclass
class SheetLayout:
    v: int
    q: int
    o: int
    var: int
    id: int
    dx: float
    dy: float
    m: float
    columns: int
    rows: int
    rowPitch: float
    bubbleR: float
    bubbles: list[Bubble] = field(default_factory=list)
    idBubbles: list[IdBubble] = field(default_factory=list)
    labels: list[dict] = field(default_factory=list)
    separators: list[dict] = field(default_factory=list)
    qr: dict = field(default_factory=dict)
    instructionY: float = 0.0

    def to_dict(self) -> dict:
        return asdict(self)


def validate_meta(v, q, o, variant, id_) -> None:
    def is_int(x):
        return isinstance(x, int) and not isinstance(x, bool)

    if v not in LAYOUT_VERSIONS:
        raise LayoutError(f"noma'lum maket versiyasi: {v}")
    if not is_int(q) or q < Q_MIN or q > Q_MAX:
        raise LayoutError(f"savollar soni {Q_MIN}-{Q_MAX} bo'lishi kerak")
    if not is_int(o) or o < O_MIN or o > O_MAX:
        raise LayoutError(f"variantlar soni {O_MIN}-{O_MAX} bo'lishi kerak")
    if not is_int(variant) or variant < 0 or variant > VAR_MAX:
        raise LayoutError(f"test varianti 0-{VAR_MAX} bo'lishi kerak")
    if id_ not in (0, 1):
        raise LayoutError("id 0 yoki 1 bo'lishi kerak")


def columns_for(q: int, v: int = 1) -> int:
    if v == 2:
        if q <= 12:
            return 1
        if q <= 34:
            return 2
        return 3
    if q <= 15:
        return 1
    if q <= 30:
        return 2
    return 3


def sheet_layout(v: int, q: int, o: int, variant: int, id_: int) -> SheetLayout:
    validate_meta(v, q, o, variant, id_)
    L = LAYOUTS[v]
    m = L["quiet"] + L["marker"] / 2
    dx = L["width"] - 2 * m
    dy = L["height"] - 2 * m

    def nx(x):
        return q6((x - m) / dx)

    def ny(y):
        return q6((y - m) / dy)

    def nr(r):
        return q6(r / dx)

    cols = columns_for(q, v)
    rows = math.ceil(q / cols)
    top = L["answersTopWithId"] if id_ == 1 else L["answersTop"]
    bottom = L["height"] - L["answersBottomGap"]
    row_pitch = _js_min((bottom - top) / rows, L["maxRowPitch"])
    col_width = (L["contentRight"] - L["contentLeft"]) / cols
    pitch_max = (col_width - L["numberWidth"] - L["columnPad"]) / o
    r = _js_min(L["rowFactor"] * row_pitch, L["pitchFactor"] * pitch_max, L["maxR"])
    pitch = _js_min(pitch_max, r * 2.8)

    bubbles: list[Bubble] = []
    labels: list[dict] = []
    separators: list[dict] = []
    for c in range(cols):
        x0 = L["contentLeft"] + c * col_width
        first_x = x0 + L["numberWidth"] + pitch / 2
        for k in range(rows):
            question = c * rows + k + 1
            if question > q:
                break
            y = top + (k + 0.5) * row_pitch
            labels.append({"question": question, "x": q6(x0 + L["numberWidth"] - 0.012), "y": q6(y)})
            for j in range(o):
                bubbles.append(Bubble(question, OPTION_LETTERS[j], nx(first_x + j * pitch), ny(y), nr(r)))
            if (k + 1) % 5 == 0 and k + 1 < rows and question < q:
                separators.append({"x1": q6(x0), "x2": q6(x0 + L["numberWidth"] + o * pitch), "y": q6(top + (k + 1) * row_pitch)})

    id_bubbles: list[IdBubble] = []
    if id_ == 1:
        for row, y in enumerate(L["idRowsY"]):
            for d in range(10):
                id_bubbles.append(IdBubble("tens" if row == 0 else "units", d, nx(L["idFirstX"] + d * L["idPitch"]), ny(y), nr(L["idR"])))

    return SheetLayout(
        v=v,
        q=q,
        o=o,
        var=variant,
        id=id_,
        dx=q6(dx),
        dy=q6(dy),
        m=q6(m),
        columns=cols,
        rows=rows,
        rowPitch=q6(row_pitch),
        bubbleR=q6(_js_min(r, L["idR"] if id_ == 1 else r)),
        bubbles=bubbles,
        idBubbles=id_bubbles,
        labels=labels,
        separators=separators,
        qr={"x": q6(L["contentRight"] - L["qrSize"]), "y": q6(L["headerTop"]), "size": L["qrSize"]},
        instructionY=q6(L["height"] - L["instructionGap"]),
    )


def layout(v: int, q: int, o: int, variant: int, id_: int) -> list[Bubble]:
    """Spetsifikatsiyadagi imzo: layout(v, q, o, var, id) -> [{question, option, cx, cy, r}]."""
    return sheet_layout(v, q, o, variant, id_).bubbles


def min_bubble_diameter_mm(l: SheetLayout, blank_width_mm: float) -> float:
    return 2 * l.bubbleR * blank_width_mm


def marker_centers_physical() -> list[tuple[float, float]]:
    """Belgi markazlari (jismoniy), ID 0..3 tartibida."""
    m = V1["quiet"] + V1["marker"] / 2
    w, h = V1["width"], V1["height"]
    return [(m, m), (w - m, m), (w - m, h - m), (m, h - m)]
