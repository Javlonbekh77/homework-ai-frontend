/** Ekrandagi ramkaning video kadridagi oʻrni (piksel). */
export type Crop = { x: number; y: number; w: number; h: number };
type Box = { left: number; top: number; width: number; height: number };

/**
 * Video ekranni `object-cover` bilan toʻldiradi: kadrning chetlari ekrandan chiqib turadi.
 * Shuni hisobga olib, ramka koʻrsatgan joyni videoning haqiqiy piksellariga oʻtkazadi.
 */
export function frameCrop(vw: number, vh: number, view: Box, frame: Box): Crop {
  const cover = Math.max(view.width / vw, view.height / vh);
  const offX = (vw * cover - view.width) / 2;
  const offY = (vh * cover - view.height) / 2;
  const x0 = Math.max(0, (frame.left - view.left + offX) / cover);
  const y0 = Math.max(0, (frame.top - view.top + offY) / cover);
  const x1 = Math.min(vw, (frame.left - view.left + frame.width + offX) / cover);
  const y1 = Math.min(vh, (frame.top - view.top + frame.height + offY) / cover);
  const x = Math.round(x0);
  const y = Math.round(y0);
  return { x, y, w: Math.max(1, Math.round(x1) - x), h: Math.max(1, Math.round(y1) - y) };
}
