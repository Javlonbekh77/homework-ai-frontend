/** Qog'oz va bir varaqdagi blanklar joylashuvi (millimetrda) */
import { CURRENT_VERSION, MIN_BUBBLE_MM, sheetLayout, V1 } from "./layout";

export type Paper = "A4" | "A5";
export type PerSheet = 1 | 2 | 4;

export const PAPERS: Record<Paper, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
};

/** Blank katakning shuncha qismini egallaydi (printer chetlari uchun joy) */
const FILL = 0.96;

export interface Cell {
  x: number; // blankning chap-tepa burchagi, mm
  y: number;
  w: number; // blank eni, mm
  h: number;
}

export interface PagePlan {
  w: number; // varaq, mm
  h: number;
  cells: Cell[];
  cuts: { x1: number; y1: number; x2: number; y2: number }[];
  blankWidthMm: number;
}

export function pagePlan(paper: Paper, per: PerSheet): PagePlan {
  const P = PAPERS[paper];
  // 2 ta blank: varaq yotiq, blanklar yonma-yon (har biri tik). 1 va 4 ta: varaq tik.
  const landscape = per === 2;
  const w = landscape ? P.h : P.w;
  const h = landscape ? P.w : P.h;
  const cols = per === 1 ? 1 : 2;
  const rows = per === 4 ? 2 : 1;
  const cw = w / cols;
  const ch = h / rows;
  const bw = Math.min(cw * FILL, (ch * FILL) / V1.height);
  const bh = bw * V1.height;
  const cells: Cell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ x: c * cw + (cw - bw) / 2, y: r * ch + (ch - bh) / 2, w: bw, h: bh });
    }
  }
  const cuts: PagePlan["cuts"] = [];
  for (let c = 1; c < cols; c++) cuts.push({ x1: c * cw, y1: 0, x2: c * cw, y2: h });
  for (let r = 1; r < rows; r++) cuts.push({ x1: 0, y1: r * ch, x2: w, y2: r * ch });
  return { w, h, cells, cuts, blankWidthMm: bw };
}

/**
 * Blank o'lchamiga qarab savollar soni chegarasi. v1: A4 - 50, A5 - 30, A6 - 20.
 * v2 (ixcham) maketda A6 ham 50 tagacha — asosiy cheklov doiracha ≥ 4 mm qoidasi.
 */
export function questionLimit(blankWidthMm: number, v: number = CURRENT_VERSION): number {
  if (v === 2) return blankWidthMm >= 95 ? 50 : 0;
  if (blankWidthMm >= 190) return 50;
  if (blankWidthMm >= 135) return 30;
  if (blankWidthMm >= 95) return 20;
  return 0;
}

export type PrintCheck = { ok: true; diameterMm: number } | { ok: false; reason: "too_many" | "too_small"; limit: number; diameterMm: number };

/** Shu sozlamada chop etish mumkinmi: savollar chegarasi va doiracha ≥ 4 mm */
export function checkPrint(paper: Paper, per: PerSheet, q: number, o: number, id: 0 | 1): PrintCheck {
  const plan = pagePlan(paper, per);
  const limit = questionLimit(plan.blankWidthMm);
  const d = 2 * sheetLayout(CURRENT_VERSION, Math.min(Math.max(q, 5), 50), o, 0, id).bubbleR * plan.blankWidthMm;
  const diameterMm = Math.round(d * 10) / 10;
  if (q > limit) return { ok: false, reason: "too_many", limit, diameterMm };
  if (d < MIN_BUBBLE_MM) return { ok: false, reason: "too_small", limit, diameterMm };
  return { ok: true, diameterMm };
}
