/**
 * Test blankining YAGONA maket spetsifikatsiyasi (v1).
 *
 * Bu fayl backend/app/omr/sheet_layout.py bilan qatorma-qator bir xil. Ikkalasini birga o'zgartiring;
 * backend/app/omr/tests/test_sheet_layout.py ikkala natijani solishtiradi.
 *
 * Ikki koordinata tizimi:
 *  - "jismoniy": blank eni = 1, bo'yi = √2 (A-seriyali qog'oz nisbati, har doim portret).
 *    Generator shu tizimda chizadi va keyin millimetrga ko'paytiradi.
 *  - "normal": chap-tepa belgi markazi = (0,0), o'ng-past belgi markazi = (1,1).
 *    Skaner faqat 4 ta belgini topadi va qolgan hamma narsani shu tizimdan hisoblaydi,
 *    shuning uchun blank qaysi o'lchamda chop etilgani ahamiyatsiz.
 *  - Radius `r` normal tizimda gorizontal birlikda: r * (belgilar orasidagi gorizontal masofa).
 *
 * Maketni o'zgartirish kerak bo'lsa, v1 ni o'zgartirmang: yangi versiya qo'shing (eski blanklar ishlayversin).
 */

export const LAYOUT_VERSIONS = [1, 2] as const;
/** Yangi blanklar shu versiyada chiqadi (v1 — eski chop etilganlar uchun saqlanadi) */
export const CURRENT_VERSION = 2;
export type LayoutVersion = (typeof LAYOUT_VERSIONS)[number];

export const Q_MIN = 5;
export const Q_MAX = 50;
export const O_MIN = 2;
export const O_MAX = 5;
export const VAR_MAX = 4;
export const OPTION_LETTERS = ["A", "B", "C", "D", "E"] as const;
/** Doiracha qog'ozda kamida shuncha mm bo'lishi kerak */
export const MIN_BUBBLE_MM = 4;

/** v1 o'lchamlari, jismoniy birlikda (blank eni = 1) */
export const V1 = {
  width: 1,
  height: Math.SQRT2,
  quiet: 0.03, // belgi atrofidagi oq hoshiya (blank chetidan)
  marker: 0.07, // ArUco belgisi tomoni (blank enining 7%)
  contentLeft: 0.06,
  contentRight: 0.94,
  headerTop: 0.115,
  qrSize: 0.165,
  titleY: 0.15,
  nameY: 0.205,
  dividerY: 0.285,
  idRowsY: [0.335, 0.39] as const, // o'nliklar va birliklar qatori
  idFirstX: 0.3,
  idPitch: 0.062,
  idR: 0.02,
  answersTopWithId: 0.435,
  answersTop: 0.31,
  answersBottomGap: 0.175, // bo'yi - shu = javoblar maydoni pasti
  instructionGap: 0.135, // bo'yi - shu = ko'rsatma qatori
  numberWidth: 0.07,
  columnPad: 0.02,
  maxRowPitch: 0.075,
  maxR: 0.02,
  rowFactor: 0.36,
  pitchFactor: 0.36,
} as const;

/**
 * v2 — ixcham maket: sarlavha bitta qatorga, jurnal raqami QR yonida, ko'rsatma pastki belgilar orasida.
 * Javoblar maydoni kattaroq, doirachalar kattaroq: A4 varaqqa 4 ta blank (har biri ~A6) sig'adi.
 * QR va belgilar joyi v1 bilan bir xil (skaner versiyani QR'dan bilib oladi).
 */
export const V2 = {
  width: 1,
  height: Math.SQRT2,
  quiet: 0.03,
  marker: 0.07,
  contentLeft: 0.06,
  contentRight: 0.94,
  headerTop: 0.115,
  qrSize: 0.165,
  titleY: 0.148,
  nameY: 0.192,
  dividerY: 0.3,
  idRowsY: [0.226, 0.272] as const,
  idFirstX: 0.2,
  idPitch: 0.054,
  idR: 0.02,
  answersTopWithId: 0.312,
  answersTop: 0.312,
  answersBottomGap: 0.115,
  instructionGap: 0.065,
  numberWidth: 0.055,
  columnPad: 0.012,
  maxRowPitch: 0.09,
  maxR: 0.028,
  rowFactor: 0.37,
  pitchFactor: 0.38,
} as const;

export type LayoutConsts = typeof V1 | typeof V2;
export const LAYOUTS: Record<LayoutVersion, LayoutConsts> = { 1: V1, 2: V2 };

export interface Bubble {
  question: number;
  option: string;
  cx: number;
  cy: number;
  r: number;
}

export interface IdBubble {
  place: "tens" | "units";
  digit: number;
  cx: number;
  cy: number;
  r: number;
}

export interface QuestionLabel {
  question: number;
  /** jismoniy: raqamning o'ng chekkasi va qator markazi */
  x: number;
  y: number;
}

export interface SheetLayout {
  v: LayoutVersion;
  q: number;
  o: number;
  var: number;
  id: 0 | 1;
  /** belgi markazlari orasidagi masofa (jismoniy) va chetdan belgi markazigacha */
  dx: number;
  dy: number;
  m: number;
  columns: number;
  rows: number;
  rowPitch: number; // jismoniy
  /** jismoniy radius (eng kichik doiracha) - mm tekshiruvi uchun */
  bubbleR: number;
  bubbles: Bubble[];
  idBubbles: IdBubble[];
  labels: QuestionLabel[];
  /** har 5 qatordan keyingi ajratuvchi chiziqlar (jismoniy) */
  separators: { x1: number; x2: number; y: number }[];
  qr: { x: number; y: number; size: number }; // jismoniy, chap-tepa burchagi
  instructionY: number;
}

export class LayoutError extends Error {}

/** Ikki tilda ham bir xil yaxlitlash (6 xona) */
export function q6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

export function validateMeta(v: number, q: number, o: number, variant: number, id: number): void {
  if (!LAYOUT_VERSIONS.includes(v as LayoutVersion)) throw new LayoutError(`noma'lum maket versiyasi: ${v}`);
  if (!Number.isInteger(q) || q < Q_MIN || q > Q_MAX) throw new LayoutError(`savollar soni ${Q_MIN}-${Q_MAX} bo'lishi kerak`);
  if (!Number.isInteger(o) || o < O_MIN || o > O_MAX) throw new LayoutError(`variantlar soni ${O_MIN}-${O_MAX} bo'lishi kerak`);
  if (!Number.isInteger(variant) || variant < 0 || variant > VAR_MAX) throw new LayoutError(`test varianti 0-${VAR_MAX} bo'lishi kerak`);
  if (id !== 0 && id !== 1) throw new LayoutError("id 0 yoki 1 bo'lishi kerak");
}

export function columnsFor(q: number, v: number = 1): number {
  if (v === 2) {
    if (q <= 12) return 1;
    if (q <= 34) return 2;
    return 3;
  }
  if (q <= 15) return 1;
  if (q <= 30) return 2;
  return 3;
}

export function sheetLayout(v: number, q: number, o: number, variant: number, id: number): SheetLayout {
  validateMeta(v, q, o, variant, id);
  const L = LAYOUTS[v as LayoutVersion];
  const m = L.quiet + L.marker / 2;
  const dx = L.width - 2 * m;
  const dy = L.height - 2 * m;
  const nx = (x: number) => q6((x - m) / dx);
  const ny = (y: number) => q6((y - m) / dy);
  const nr = (r: number) => q6(r / dx);

  const cols = columnsFor(q, v);
  const rows = Math.ceil(q / cols);
  const top = id === 1 ? L.answersTopWithId : L.answersTop;
  const bottom = L.height - L.answersBottomGap;
  const rowPitch = Math.min((bottom - top) / rows, L.maxRowPitch);
  const colWidth = (L.contentRight - L.contentLeft) / cols;
  const pitchMax = (colWidth - L.numberWidth - L.columnPad) / o;
  const r = Math.min(L.rowFactor * rowPitch, L.pitchFactor * pitchMax, L.maxR);
  const pitch = Math.min(pitchMax, r * 2.8);

  const bubbles: Bubble[] = [];
  const labels: QuestionLabel[] = [];
  const separators: { x1: number; x2: number; y: number }[] = [];
  for (let c = 0; c < cols; c++) {
    const x0 = L.contentLeft + c * colWidth;
    const firstX = x0 + L.numberWidth + pitch / 2;
    for (let k = 0; k < rows; k++) {
      const question = c * rows + k + 1;
      if (question > q) break;
      const y = top + (k + 0.5) * rowPitch;
      labels.push({ question, x: q6(x0 + L.numberWidth - 0.012), y: q6(y) });
      for (let j = 0; j < o; j++) {
        bubbles.push({ question, option: OPTION_LETTERS[j], cx: nx(firstX + j * pitch), cy: ny(y), r: nr(r) });
      }
      if ((k + 1) % 5 === 0 && k + 1 < rows && question < q) {
        separators.push({ x1: q6(x0), x2: q6(x0 + L.numberWidth + o * pitch), y: q6(top + (k + 1) * rowPitch) });
      }
    }
  }

  const idBubbles: IdBubble[] = [];
  if (id === 1) {
    L.idRowsY.forEach((y, row) => {
      for (let d = 0; d < 10; d++) {
        idBubbles.push({ place: row === 0 ? "tens" : "units", digit: d, cx: nx(L.idFirstX + d * L.idPitch), cy: ny(y), r: nr(L.idR) });
      }
    });
  }

  return {
    v: v as LayoutVersion,
    q,
    o,
    var: variant,
    id: id as 0 | 1,
    dx: q6(dx),
    dy: q6(dy),
    m: q6(m),
    columns: cols,
    rows,
    rowPitch: q6(rowPitch),
    bubbleR: q6(Math.min(r, id === 1 ? L.idR : r)),
    bubbles,
    idBubbles,
    labels,
    separators,
    qr: { x: q6(L.contentRight - L.qrSize), y: q6(L.headerTop), size: L.qrSize },
    instructionY: q6(L.height - L.instructionGap),
  };
}

/** Spetsifikatsiyadagi imzo: layout(v, q, o, var, id) → [{question, option, cx, cy, r}] */
export function layout(v: number, q: number, o: number, variant: number, id: number): Bubble[] {
  return sheetLayout(v, q, o, variant, id).bubbles;
}

/** Shu blank eni (mm) bilan chop etilganda eng kichik doiracha diametri, mm */
export function minBubbleDiameterMm(l: SheetLayout, blankWidthMm: number): number {
  return 2 * l.bubbleR * blankWidthMm;
}
