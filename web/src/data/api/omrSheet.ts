/**
 * Doirachali test blanki skaneri — haqiqiy backend: POST /api/omr/sheet/read-frame.
 * Koordinatalar asl kadr boʻyicha 0..1.
 */

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const API_KEY = "smartcheck.omrApi";
/** Vaqtinchalik: sinov davrida OpenCV backend shu tunnel orqali ishlaydi (doimiy server qoʻyilguncha) */
const DEFAULT_OMR_API = "https://without-foster-weight-apache.trycloudflare.com/api";
/** oʻchib qolgan eski tunnel manzillari: eslab qolingan boʻlsa, unutiladi */
const DEAD_APIS = ["targeted-airports-logos-platinum", "enhance-watched-universe-introduces"];

/**
 * Skaner backend manzili. Sayt (Vercel) faqat frontend: OpenCV backend boshqa joyda ishlaydi.
 * Tartib: VITE_OMR_API_URL -> sahifa manzilidagi `?api=https://…` (eslab qolinadi; `?api=off` — oʻchirish) -> /api.
 */
export function omrApiBase(): string {
  const env = (import.meta.env.VITE_OMR_API_URL as string | undefined)?.replace(/\/$/, "");
  if (env) return env;
  try {
    // eski (oʻchgan) tunnel manzili eslab qolingan boʻlsa — unutamiz
    const stored = localStorage.getItem(API_KEY);
    if (stored && DEAD_APIS.some((d) => stored.includes(d))) localStorage.removeItem(API_KEY);
    const p = new URLSearchParams(window.location.search).get("api");
    if (p === "off") localStorage.removeItem(API_KEY);
    else if (p && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(p)) localStorage.setItem(API_KEY, `${p.replace(/\/$/, "")}/api`);
    return localStorage.getItem(API_KEY) ?? (import.meta.env.DEV ? BASE : DEFAULT_OMR_API);
  } catch {
    return import.meta.env.DEV ? BASE : DEFAULT_OMR_API;
  }
}

export type SheetMeta = { v: number; t: string; q: number; o: number; var: number; s: string | null; id: 0 | 1 };
export type AnswerStatus = "single" | "blank" | "multiple" | "unclear";

export type SheetAnswer = {
  q: number;
  choice: string | null;
  status: AnswerStatus;
  conf: number;
  fills: number[];
  center: [number, number];
  bubbles: [number, number][];
};

export type SheetRead = {
  meta: SheetMeta | null;
  qr: boolean;
  status: "ok" | "no_qr";
  corners: [number, number][]; // TL, TR, BR, BL belgilar markazlari
  skew: number;
  markers: number;
  student_number: number | null;
  student_number_status?: string;
  answers: SheetAnswer[];
  bubble_px?: number;
  radius?: number; // doiracha radiusi, kadrning uzun tomoniga nisbatan
};

export type FrameQuality = { blur: boolean; dark: boolean; too_small: boolean; no_markers: boolean; markers: number; brightness: number; lap_var: number };
export type FrameResult = { sheets: SheetRead[]; quality: FrameQuality; ms: number };

export class SheetScanError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function readSheetFrame(frame: Blob, metaHint: SheetMeta | null, signal?: AbortSignal): Promise<FrameResult> {
  const fd = new FormData();
  fd.append("frame", frame, "frame.jpg");
  if (metaHint) fd.append("meta_hint", JSON.stringify(metaHint));
  let res: Response;
  try {
    res = await fetch(`${omrApiBase()}/omr/sheet/read-frame`, { method: "POST", body: fd, signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new SheetScanError("network", 0);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new SheetScanError(typeof data?.detail === "string" ? data.detail : `HTTP ${res.status}`, res.status);
  }
  return (await res.json()) as FrameResult;
}
