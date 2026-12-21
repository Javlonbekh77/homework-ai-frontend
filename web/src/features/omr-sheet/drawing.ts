/**
 * Bitta blankni "chizish ro'yxati"ga aylantirish. Ro'yxat jismoniy birlikda (blank eni = 1).
 * SVG ko'rinish ham, PDF ham aynan shu ro'yxatdan chiziladi, shuning uchun ekranda ko'ringan
 * blank va chop etilgan blank bir xil.
 */
import QRCode from "qrcode";
import { markerCells } from "./aruco";
import { sheetLayout, V1, type SheetLayout } from "./layout";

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
  const px = (u: number) => l.m + u * l.dx;
  const py = (v: number) => l.m + v * l.dy;

  // 1. Burchak belgilari
  markerCentersPhysical().forEach(([x, y], i) => ops.push(...markerOps(i, x, y)));

  // 2. QR-kod
  ops.push(...qrOps(qrText(meta), l.qr.x, l.qr.y, l.qr.size));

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
    const labelX = V1.idFirstX - V1.idR - 0.018;
    ops.push({ k: "text", x: labelX, y: V1.idRowsY[0] + 0.007, size: 0.017, text: "O'nlik", anchor: "end", color: INK });
    ops.push({ k: "text", x: labelX, y: V1.idRowsY[1] + 0.007, size: 0.017, text: "Birlik", anchor: "end", color: INK });
    for (const b of l.idBubbles) {
      const r = b.r * l.dx;
      ops.push({ k: "circle", cx: px(b.cx), cy: py(b.cy), r, stroke: INK, sw: 0.0022 });
      ops.push({ k: "text", x: px(b.cx), y: py(b.cy) + r * 0.38, size: r * 1.05, text: String(b.digit), anchor: "middle", color: LIGHT, bold: true });
    }
  }

  // 5. Javoblar maydoni
  const numSize = Math.min(0.024, l.rowPitch * 0.42);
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

  // 6. Ko'rsatma qatori
  const iy = l.instructionY;
  const ir = 0.011;
  ops.push({ k: "text", x: left, y: iy + 0.006, size: 0.016, text: "Doirachani to'liq bo'yang:", anchor: "start", color: INK });
  ops.push({ k: "circle", cx: left + 0.255, cy: iy, r: ir, fill: INK, stroke: INK, sw: 0.0022 });
  ops.push({ k: "text", x: left + 0.32, y: iy + 0.006, size: 0.016, text: "Bunday emas:", anchor: "start", color: INK });
  const bad = [left + 0.47, left + 0.52, left + 0.57];
  bad.forEach((x) => ops.push({ k: "circle", cx: x, cy: iy, r: ir, stroke: INK, sw: 0.0022 }));
  // ✓
  ops.push({ k: "line", x1: bad[0] - 0.006, y1: iy, x2: bad[0] - 0.001, y2: iy + 0.006, sw: 0.0025, color: INK });
  ops.push({ k: "line", x1: bad[0] - 0.001, y1: iy + 0.006, x2: bad[0] + 0.008, y2: iy - 0.007, sw: 0.0025, color: INK });
  // ✗
  ops.push({ k: "line", x1: bad[1] - 0.007, y1: iy - 0.007, x2: bad[1] + 0.007, y2: iy + 0.007, sw: 0.0025, color: INK });
  ops.push({ k: "line", x1: bad[1] - 0.007, y1: iy + 0.007, x2: bad[1] + 0.007, y2: iy - 0.007, sw: 0.0025, color: INK });
  // ◐ (chap yarmi bo'yalgan)
  ops.push({ k: "rect", x: bad[2] - ir * 0.72, y: iy - ir * 0.68, w: ir * 0.72, h: ir * 1.36, fill: INK });
  ops.push({ k: "text", x: V1.contentRight, y: iy + 0.006, size: 0.013, text: `${meta.t}${meta.s ? ` · ${meta.s}` : ""}`, anchor: "end", color: GUIDE });

  return { ops, layout: l };
}
