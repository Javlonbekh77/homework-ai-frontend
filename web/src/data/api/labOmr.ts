/**
 * OMR laboratoriyasi — haqiqiy backend bilan ishlaydi (mock emas): /api/lab/omr/*.
 * Barcha soʻrovlarga `X-Lab-Password` sarlavhasi qoʻshiladi.
 */

import { omrApiBase } from "./omrSheet";

/** VITE_API_BASE_URL boʻlmasa — skaner bilan bir xil server (deploy qilingan saytda OMR backend tunneli) */
export const AI_KEY = "smartcheck.aiApi";

/**
 * Nazorat ishi uchun lokal AI serveri (oʻqituvchi kompyuteri, tunnel orqali).
 * Sahifa manzilidagi `?ai=https://…` eslab qolinadi va oʻchmaydi (`?ai=off` — oʻchirish).
 * Oʻrnatilmagan boʻlsa — asosiy server.
 */
/** qaysi serverga yuboriladi (ekranda koʻrsatish uchun) */
export const writtenServer = () => (aiApiBase() ?? base()).replace(/^https?:\/\//, "").replace(/\/api$/, "");

export function aiApiBase(): string | null {
  try {
    const p = new URLSearchParams(window.location.search).get("ai");
    if (p === "off") localStorage.removeItem(AI_KEY);
    else if (p && /^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(p)) localStorage.setItem(AI_KEY, `${p.replace(/\/$/, "")}/api`);
    return localStorage.getItem(AI_KEY);
  } catch {
    return null;
  }
}

const base = () => (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? omrApiBase();

export type OmrRect = { x: number; y: number; w: number; h: number }; // 0..1, rasm oʻlchamiga nisbatan

export type OmrItem = {
  problem: string;
  problem_conf: number;
  answer: string | null;
  answer_conf: number;
  answer_char_confs: number[];
  circle: OmrRect;
  box: OmrRect | null;
};

export type OmrResult = {
  read_id: string;
  elapsed_ms: number;
  width: number;
  height: number;
  items: OmrItem[];
  orphan_boxes: { answer: string; conf: number; box: OmrRect }[];
};

export type OmrSamplesResult = {
  saved_chars: number;
  saved_fields: number;
  skipped: { index: number; field?: string; reason: string }[];
};

export type OmrLabel = { misol: string; javob: string };
export type OmrRealPage = { page: number; files: string[]; labels: OmrLabel[] };
export type OmrRealSaved = { page: number; file: string; added: number; updated: number; labels_on_page: number };

export class LabError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request(path: string, password: string, init: RequestInit = {}, prefix = "/lab/omr", root = base()): Promise<Response> {
  const headers = new Headers(init.headers);
  if (password) headers.set("X-Lab-Password", password);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(`${root}${prefix}${path}`, { ...init, headers, signal: init.signal });
  } catch {
    throw new LabError("network", 0);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = data?.detail;
    const text = typeof detail === "string" ? detail : Array.isArray(detail) ? "Notoʻgʻri qiymat" : `HTTP ${res.status}`;
    throw new LabError(text, res.status);
  }
  return res;
}

async function call<T>(path: string, password: string, init: RequestInit = {}): Promise<T> {
  return (await (await request(path, password, init)).json()) as T;
}

/** Jonli test tekshiruvi: bitta kadrning qatori (ramkalar 0..1, [x0, y0, x1, y1], asl kadr boʻyicha) */
export type LiveRow = {
  index: number;
  number_read: number | null;
  number_conf: number;
  letter: "a" | "b" | "c" | "d";
  letter_conf: number;
  letter_box: [number, number, number, number];
  row_box: [number, number, number, number];
};

export type LiveFrame = {
  page_found: boolean;
  quality: { blur: boolean; dark: boolean; too_far: boolean };
  rows: LiveRow[];
  ms: number;
};

/** Test varagʻidagi bitta "son + harf" jufti (ramkalar 0..1, [x0, y0, x1, y1], asl rasm boʻyicha) */
export type SheetPair = {
  number: number | null;
  number_conf: number;
  letter: "a" | "b" | "c" | "d";
  letter_conf: number;
  letter_scores: Record<string, number>;
  box: [number, number, number, number];
  number_box: [number, number, number, number] | null;
  letter_box: [number, number, number, number];
  by: "cnn" | "rules" | "v2";
  /** model=v2 boʻlganda: hozirgi (eski) usul oʻqigan harf, solishtirish uchun */
  v1_letter?: "a" | "b" | "c" | "d";
};

/** Harfni oʻqish modeli: v2 — daftar namunalari bilan sozlangan (standart), v1 — eski */
export type LetterModel = "v1" | "v2";

export type SheetResult = { width: number; height: number; ms: number; pairs: SheetPair[]; lone: [number, number, number, number][] };

/** Nazorat ishi qatori: AI oʻqigan matn + server kodi tekshiruvi */
export type WrittenRow = { text: string; kind: "arith" | "equation" | "answer" | "text"; ok: boolean | null; note: string | null };
/** masala boʻyicha xulosa: by=code — kalkulyator tekshirgan, by=ai — AI baholagan (oʻqituvchi koʻrsin) */
export type WrittenProblem = { number: string; rows: number[]; verdict: "correct" | "wrong" | "unclear"; by: "code" | "ai"; reason: string | null };
export type WrittenResult = {
  model: string;
  ms: number;
  rows: WrittenRow[];
  problems: WrittenProblem[];
  summary: { ok: number; wrong: number; checked: number };
  score: { total: number; correct: number; wrong: number; unclear: number };
};

export const labOmr = {
  /** butun test varagʻini oʻqish: sahifadagi barcha juftlar (joylashuvdan qatʼi nazar) */
  testSheet: (password: string, image: Blob, model: LetterModel = "v2") => {
    const form = new FormData();
    form.append("image", image, "sheet.jpg");
    form.append("model", model);
    return call<SheetResult>("/test-sheet", password, { method: "POST", body: form });
  },
  /** /api/omr/test/read-frame — bitta kamera kadri */
  readFrame: async (password: string, frame: Blob, expectedCount?: number, signal?: AbortSignal) => {
    const form = new FormData();
    form.append("frame", frame, "frame.jpg");
    if (expectedCount) form.append("expected_count", String(expectedCount));
    const res = await request("/read-frame", password, { method: "POST", body: form, signal }, "/omr/test");
    return (await res.json()) as LiveFrame;
  },
  /** nazorat ishi: lokal AI (Ollama) matnga oʻtkazadi, hisob/tenglamalarni server tekshiradi */
  written: (password: string, image: Blob) => {
    const form = new FormData();
    form.append("image", image, "work.jpg");
    return request("/written", password, { method: "POST", body: form }, "/lab/omr", aiApiBase() ?? base()).then((r) => r.json() as Promise<WrittenResult>);
  },
  ping: (password: string) => call<{ ok: true; max_bytes: number }>("/ping", password),
  read: (password: string, image: Blob) => {
    const form = new FormData();
    form.append("image", image, "page.jpg");
    return call<OmrResult>("/read", password, { method: "POST", body: form });
  },
  saveSamples: (password: string, readId: string, items: { index: number; answer?: string; problem?: string }[]) =>
    call<OmrSamplesResult>("/samples", password, { method: "POST", body: JSON.stringify({ read_id: readId, items }) }),
  /** eval toʻplamidagi sahifalar (backend/app/omr/tests/real) */
  realList: (password: string) => call<{ pages: OmrRealPage[] }>("/real", password),
  /** sahifaning kichik surati — parol bilan olinadi, object URL qaytadi */
  realThumb: async (password: string, page: number) => URL.createObjectURL(await (await request(`/real/${page}/thumb`, password)).blob()),
  /** asl suratni eval toʻplamiga saqlash; page = null — yangi sahifa */
  saveReal: (password: string, readId: string, page: number | null, labels: OmrLabel[]) =>
    call<OmrRealSaved>("/real", password, { method: "POST", body: JSON.stringify({ read_id: readId, page, labels }) }),
};

/** Javoblarni solishtirish uchun: boʻshliqlar va turli minus belgilarini bir xillashtirish */
export const normAnswer = (s: string) => s.replace(/\s+/g, "").replace(/[−–—]/g, "-");
