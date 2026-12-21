/**
 * Blanklarni PDF qilish (pdf-lib, brauzerda, serversiz). Bir xil kirish → bayt-bayt bir xil PDF:
 * sana va dastur nomi yozilmaydi, hamma narsa chizish ro'yxatidan aniq tartibda chiziladi.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { blankOps, pdfSafe, type BlankContent, type Op } from "./drawing";
import { pagePlan, type Paper, type PerSheet } from "./page";

const MM = 72 / 25.4;

function color(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function drawOps(page: PDFPage, ops: Op[], x0: number, y0: number, scale: number, fonts: { reg: PDFFont; bold: PDFFont }) {
  const H = page.getHeight();
  const X = (x: number) => (x0 + x * scale) * MM;
  const Y = (y: number) => H - (y0 + y * scale) * MM;
  const S = (v: number) => v * scale * MM;
  for (const op of ops) {
    if (op.k === "rect") {
      page.drawRectangle({ x: X(op.x), y: Y(op.y + op.h), width: S(op.w), height: S(op.h), color: color(op.fill) });
    } else if (op.k === "circle") {
      page.drawCircle({
        x: X(op.cx),
        y: Y(op.cy),
        size: S(op.r),
        color: op.fill ? color(op.fill) : undefined,
        borderColor: op.stroke ? color(op.stroke) : undefined,
        borderWidth: op.sw ? S(op.sw) : 0,
      });
    } else if (op.k === "line") {
      page.drawLine({
        start: { x: X(op.x1), y: Y(op.y1) },
        end: { x: X(op.x2), y: Y(op.y2) },
        thickness: S(op.sw),
        color: color(op.color),
        dashArray: op.dash ? [S(op.dash), S(op.dash)] : undefined,
      });
    } else {
      const font = op.bold ? fonts.bold : fonts.reg;
      const text = pdfSafe(op.text);
      const size = S(op.size);
      const w = font.widthOfTextAtSize(text, size);
      const dx = op.anchor === "middle" ? -w / 2 : op.anchor === "end" ? -w : 0;
      page.drawText(text, { x: X(op.x) + dx, y: Y(op.y), size, font, color: color(op.color) });
    }
  }
}

export async function blanksPdf(blanks: BlankContent[], paper: Paper, per: PerSheet, title = "SmartCheck blanklari"): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(pdfSafe(title), { showInWindowTitleBar: false });
  const fonts = { reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const plan = pagePlan(paper, per);
  const cache = new Map<string, Op[]>();
  for (let i = 0; i < blanks.length; i += per) {
    const page = doc.addPage([plan.w * MM, plan.h * MM]);
    for (const cut of plan.cuts) {
      page.drawLine({
        start: { x: cut.x1 * MM, y: (plan.h - cut.y1) * MM },
        end: { x: cut.x2 * MM, y: (plan.h - cut.y2) * MM },
        thickness: 0.5,
        color: color("#9A9A9A"),
        dashArray: [4, 4],
      });
    }
    blanks.slice(i, i + per).forEach((b, j) => {
      const key = JSON.stringify(b);
      const ops = cache.get(key) ?? blankOps(b).ops;
      cache.set(key, ops);
      const cell = plan.cells[j];
      drawOps(page, ops, cell.x, cell.y, cell.w, fonts);
    });
  }
  return doc.save({ useObjectStreams: false });
}

export function downloadBytes(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** PDF'ni yashirin oynada ochib, chop etish oynasini chaqiradi */
export function printBytes(bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      window.open(url, "_blank");
    }
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(frame);
}
