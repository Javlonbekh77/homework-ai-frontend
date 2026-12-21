/**
 * Bitta blankni "chizish ro'yxati"ga aylantirish. Ro'yxat jismoniy birlikda (blank eni = 1).
 * SVG ko'rinish ham, PDF ham aynan shu ro'yxatdan chiziladi, shuning uchun ekranda ko'ringan
 * blank va chop etilgan blank bir xil.
 */
import QRCode from "qrcode";
import { markerCells } from "./aruco";
import { sheetLayout, V1, V2, type SheetLayout } from "./layout";

export type Op =
  | { k: "rect"; x: number; y: number; w: number; h: number; fill: string }
  | { k: "circle"; cx: number; cy: number; r: number; stroke?: string; sw?: number; fill?: string }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; sw: number; color: string; dash?: number }
  | { k: "text"; x: number; y: number; size: number; text: string; anchor: "start" | "middle" | "end"; color: string; bold?: boolean };

/** QR-kod ichidagi ixcham JSON (spetsifikatsiya bo'yicha) */
export interface SheetMeta {
  v: number;
  t: string; // test ID
  q: number;
  o: number;
  var: number; // 0 = variantsiz, 1-4 = I-IV
  s: string | null; // o'quvchi ID (ismli blank) yoki null
  id: 0 | 1; // o'quvchi raqami bloki bormi
}

export interface BlankContent {
  meta: SheetMeta;
  title: string;
  className: string;
  subject: string;
  studentName: string | null;
}

export const ROMAN = ["", "I", "II", "III", "IV"] as const;
const INK = "#000000";
const LIGHT = "#BBBBBB";
const GUIDE = "#9A9A9A";

export function qrText(m: SheetMeta): string {
  return JSON.stringify({ v: m.v, t: m.t, q: m.q, o: m.o, var: m.var, s: m.s, id: m.id });
}

/** PDF standart shriftida yo'q belgilarni almashtirish (oʻ → o', “ ” → ") */
export function pdfSafe(s: string): string {
  return s
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?");
}

function clip(s: string, max: number) {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function markerOps(id: number, cx: number, cy: number): Op[] {
  const size = V1.marker;
  const cell = size / 6;
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;
  // butun belgi qora kvadrat, ustidan oq kataklar: qatorlar orasida tirqish qolmaydi
  const ops: Op[] = [{ k: "rect", x: x0, y: y0, w: size, h: size, fill: INK }];
  markerCells(id).forEach((row, y) => {
    let start = -1;
    for (let x = 0; x <= 6; x++) {
      const white = x < 6 && !row[x];
      if (white && start < 0) start = x;
      if (!white && start >= 0) {
        ops.push({ k: "rect", x: x0 + start * cell, y: y0 + y * cell, w: (x - start) * cell, h: cell, fill: "#FFFFFF" });
        start = -1;
      }
    }
  });
  return ops;
}

function qrOps(text: string, x: number, y: number, size: number): Op[] {
  const qr = QRCode.create(text, { errorCorrectionLevel: "L" });
  const n = qr.modules.size;
  const margin = 2;
  const cell = size / (n + 2 * margin);
  const ops: Op[] = [];
  for (let r = 0; r < n; r++) {
    let start = -1;
    for (let c = 0; c <= n; c++) {
      const dark = c < n && qr.modules.get(r, c);
      if (dark && start < 0) start = c;
      if (!dark && start >= 0) {
        ops.push({ k: "rect", x: x + (margin + start) * cell, y: y + (margin + r) * cell, w: (c - start) * cell, h: cell * 1.06, fill: INK });
        start = -1;
      }
    }
  }
  return ops;
}

export function markerCentersPhysical(): [number, number][] {
  const m = V1.quiet + V1.marker / 2;
  return [
    [m, m],
    [V1.width - m, m],
    [V1.width - m, V1.height - m],
    [m, V1.height - m],
  ];
}

export function blankOps(c: BlankContent): { ops: Op[]; layout: SheetLayout } {
  const { meta } = c;
  const l = sheetLayout(meta.v, meta.q, meta.o, meta.var, meta.id);
  const ops: Op[] = [];

  // 1. Burchak belgilari
  markerCentersPhysical().forEach(([x, y], i) => ops.push(...markerOps(i, x, y)));

  // 2. QR-kod
  ops.push(...qrOps(qrText(meta), l.qr.x, l.qr.y, l.qr.size));

  if (meta.v === 2) {
    v2Header(ops, c, l);
  } else {
    v1Header(ops, c, l);
  }
  answerOps(ops, l);
  if (meta.v === 2) v2Footer(ops, c);
  else v1Footer(ops, c, l);
  return { ops, layout: l };
}

function answerOps(ops: Op[], l: SheetLayout) {
  const px = (u: number) => l.m + u * l.dx;
  const py = (v: number) => l.m + v * l.dy;
  const numSize = Math.min(l.v === 2 ? 0.026 : 0.024, l.rowPitch * 0.42);
  for (const lb of l.labels) {
    ops.push({ k: "text", x: lb.x, y: lb.y + numSize * 0.36, size: numSize, text: String(lb.question), anchor: "end", color: INK, bold: true });
  }
  for (const b of l.bubbles) {
    const r = b.r * l.dx;
    ops.push({ k: "circle", cx: px(b.cx), cy: py(b.cy), r, stroke: INK, sw: 0.0022 });
    ops.push({ k: "text", x: px(b.cx), y: py(b.cy) + r * 0.38, size: r * 1.05, text: b.option, anchor: "middle", color: LIGHT, bold: true });
  }
  for (const s of l.separators) {
    ops.push({ k: "line", x1: s.x1, y1: s.y, x2: s.x2, y2: s.y, sw: 0.0012, color: GUIDE });
  }
}

function idOps(ops: Op[], l: SheetLayout, labelX: number, rowsY: readonly number[], labelSize: number) {
  const px = (u: number) => l.m + u * l.dx;
  const py = (v: number) => l.m + v * l.dy;
  ops.push({ k: "text", x: labelX, y: rowsY[0] + labelSize * 0.4, size: labelSize, text: "O'nlik", anchor: "end", color: INK });
  ops.push({ k: "text", x: labelX, y: rowsY[1] + labelSize * 0.4, size: labelSize, text: "Birlik", anchor: "end", color: INK });
  for (const b of l.idBubbles) {
    const r = b.r * l.dx;
    ops.push({ k: "circle", cx: px(b.cx), cy: py(b.cy), r, stroke: INK, sw: 0.0022 });
    ops.push({ k: "text", x: px(b.cx), y: py(b.cy) + r * 0.38, size: r * 1.05, text: String(b.digit), anchor: "middle", color: LIGHT, bold: true });
  }
}

/** v2: ixcham sarlavha — brend yuqori belgilar orasida, bitta sarlavha qatori, ism, jurnal raqami QR yonida */
function v2Header(ops: Op[], c: BlankContent, l: SheetLayout) {
  const { meta } = c;
  const L = V2;
  const left = L.contentLeft;
  const headerRight = l.qr.x - 0.02;
  ops.push({ k: "text", x: L.width / 2, y: L.quiet + L.marker / 2 + 0.008, size: 0.02, text: "SmartCheck", anchor: "middle", color: GUIDE, bold: true });
  const heading = [c.title, c.className, meta.id === 1 ? c.subject : ""].filter(Boolean).join(" · ");
  ops.push({ k: "text", x: left, y: L.titleY, size: 0.026, text: clip(heading, 34), anchor: "start", color: INK, bold: true });
  if (c.studentName) {
    ops.push({ k: "text", x: left, y: L.nameY, size: 0.024, text: clip(c.studentName, 26), anchor: "start", color: INK });
  } else {
    ops.push({ k: "text", x: left, y: L.nameY, size: 0.02, text: "Ism:", anchor: "start", color: INK });
    ops.push({ k: "line", x1: left + 0.05, y1: L.nameY + 0.004, x2: meta.var > 0 ? headerRight - 0.16 : headerRight, y2: L.nameY + 0.004, sw: 0.0015, color: INK });
  }
  if (meta.var > 0) {
    ops.push({ k: "text", x: headerRight, y: L.nameY, size: 0.022, text: `Variant: ${ROMAN[meta.var]}`, anchor: "end", color: INK, bold: true });
  }
  if (meta.id === 1) {
    idOps(ops, l, L.idFirstX - L.idR - 0.012, L.idRowsY, 0.015);
  } else if (c.subject) {
    ops.push({ k: "text", x: left, y: L.nameY + 0.04, size: 0.017, text: c.subject, anchor: "start", color: GUIDE });
  }
  ops.push({ k: "line", x1: left, y1: L.dividerY, x2: L.contentRight, y2: L.dividerY, sw: 0.002, color: INK });
}

/** v2: ko'rsatma pastki ikki belgi orasida */
function v2Footer(ops: Op[], c: BlankContent) {
  const L = V2;
  const iy = L.height - L.instructionGap;
  const ir = 0.01;
  const x0 = L.quiet + L.marker + 0.03;
  ops.push({ k: "text", x: x0, y: iy + 0.005, size: 0.015, text: "To'liq bo'yang:", anchor: "start", color: INK });
  ops.push({ k: "circle", cx: x0 + 0.135, cy: iy, r: ir, fill: INK, stroke: INK, sw: 0.0022 });
  ops.push({ k: "text", x: x0 + 0.17, y: iy + 0.005, size: 0.015, text: "Bunday emas:", anchor: "start", color: INK });
  badMarks(ops, [x0 + 0.3, x0 + 0.345, x0 + 0.39], iy, ir);
  const meta = c.meta;
  ops.push({ k: "text", x: L.width - L.quiet - L.marker - 0.03, y: iy + 0.005, size: 0.012, text: `${meta.t}${meta.s ? ` · ${meta.s}` : ""}`, anchor: "end", color: GUIDE });
}

function badMarks(ops: Op[], bad: number[], iy: number, ir: number) {
  bad.forEach((x) => ops.push({ k: "circle", cx: x, cy: iy, r: ir, stroke: INK, sw: 0.0022 }));
  const k = ir / 0.011;
  // ✓
  ops.push({ k: "line", x1: bad[0] - 0.006 * k, y1: iy, x2: bad[0] - 0.001 * k, y2: iy + 0.006 * k, sw: 0.0025, color: INK });
  ops.push({ k: "line", x1: bad[0] - 0.001 * k, y1: iy + 0.006 * k, x2: bad[0] + 0.008 * k, y2: iy - 0.007 * k, sw: 0.0025, color: INK });
  // ✗
  ops.push({ k: "line", x1: bad[1] - 0.007 * k, y1: iy - 0.007 * k, x2: bad[1] + 0.007 * k, y2: iy + 0.007 * k, sw: 0.0025, color: INK });
  ops.push({ k: "line", x1: bad[1] - 0.007 * k, y1: iy + 0.007 * k, x2: bad[1] + 0.007 * k, y2: iy - 0.007 * k, sw: 0.0025, color: INK });
  // ◐ (chap yarmi bo'yalgan)
  ops.push({ k: "rect", x: bad[2] - ir * 0.72, y: iy - ir * 0.68, w: ir * 0.72, h: ir * 1.36, fill: INK });
}

function v1Header(ops: Op[], c: BlankContent, l: SheetLayout) {
  const { meta } = c;
  // 3. Sarlavha
  const left = V1.contentLeft;
  const headerRight = l.qr.x - 0.02;
  const heading = [c.title, c.className].filter(Boolean).join(" · ");
  ops.push({ k: "text", x: left, y: V1.titleY, size: 0.022, text: "SmartCheck", anchor: "start", color: GUIDE, bold: true });
  ops.push({ k: "text", x: left, y: V1.titleY + 0.032, size: 0.026, text: clip(heading, 40), anchor: "start", color: INK, bold: true });
  const nameY = V1.nameY + 0.025;
  if (c.studentName) {
    ops.push({ k: "text", x: left, y: nameY, size: 0.022, text: `Ism: ${clip(c.studentName, 30)}`, anchor: "start", color: INK });
  } else {
    ops.push({ k: "text", x: left, y: nameY, size: 0.022, text: "Ism:", anchor: "start", color: INK });
    ops.push({ k: "line", x1: left + 0.055, y1: nameY + 0.004, x2: left + 0.45, y2: nameY + 0.004, sw: 0.0015, color: INK });
  }
  if (meta.var > 0) {
    ops.push({ k: "text", x: headerRight, y: nameY, size: 0.022, text: `Variant: ${ROMAN[meta.var]}`, anchor: "end", color: INK, bold: true });
  }
  ops.push({ k: "text", x: left, y: nameY + 0.036, size: 0.016, text: c.subject, anchor: "start", color: GUIDE });
  ops.push({ k: "line", x1: left, y1: V1.dividerY, x2: V1.contentRight, y2: V1.dividerY, sw: 0.002, color: INK });

  // 4. O'quvchi raqami bloki (umumiy blank)
  if (meta.id === 1) {
    ops.push({ k: "text", x: left, y: V1.idRowsY[0] - 0.026, size: 0.016, text: "Jurnal raqamingizni belgilang", anchor: "start", color: INK, bold: true });
    idOps(ops, l, V1.idFirstX - V1.idR - 0.018, V1.idRowsY, 0.017);
  }
}

function v1Footer(ops: Op[], c: BlankContent, l: SheetLayout) {
  const { meta } = c;
  const left = V1.contentLeft;
  // 6. Ko'rsatma qatori
  const iy = l.instructionY;
  const ir = 0.011;
  ops.push({ k: "text", x: left, y: iy + 0.006, size: 0.016, text: "Doirachani to'liq bo'yang:", anchor: "start", color: INK });
  ops.push({ k: "circle", cx: left + 0.255, cy: iy, r: ir, fill: INK, stroke: INK, sw: 0.0022 });
  ops.push({ k: "text", x: left + 0.32, y: iy + 0.006, size: 0.016, text: "Bunday emas:", anchor: "start", color: INK });
  badMarks(ops, [left + 0.47, left + 0.52, left + 0.57], iy, ir);
  ops.push({ k: "text", x: V1.contentRight, y: iy + 0.006, size: 0.013, text: `${meta.t}${meta.s ? ` · ${meta.s}` : ""}`, anchor: "end", color: GUIDE });
}
