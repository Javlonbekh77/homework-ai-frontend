/**
 * Skaner natijalari xulosasini Telegram guruhga (ota-onalar guruhi) yuborish: /api/omr/report.
 * Matn serverda tuziladi; bu yerdan faqat raqamlar ketadi.
 */
import { omrApiBase } from "./omrSheet";

export type BotStatus = { configured: boolean; bot: string | null; error?: string };
export type TgGroup = { id: number; title: string };
export type ReportRow = { label: string; correct: number; total: number };
export type ReportInput = {
  chat_id: number;
  title: string;
  /** test — "savol", control (yozma ish / uy vazifasi) — "misol" */
  kind?: "test" | "control";
  total_q: number;
  checked: number;
  class_size?: number | null;
  scores: number[];
  /** baholar (2–5), taqsimot uchun */
  grades?: number[];
  hard: [number, number][];
  rows?: ReportRow[] | null;
};

export class ReportError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${omrApiBase()}/omr/report${path}`, init);
  } catch {
    throw new ReportError("network", 0);
  }
  const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  if (!res.ok) throw new ReportError(typeof data?.detail === "string" ? data.detail : `HTTP ${res.status}`, res.status);
  return data as T;
}

export const omrReport = {
  status: () => call<BotStatus>("/status"),
  groups: () => call<{ groups: TgGroup[] }>("/groups").then((r) => r.groups),
  send: (r: ReportInput) =>
    call<{ ok: true }>("/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) }),
};

const CHAT_KEY = "smartcheck.report.chat";
export function savedGroup(): TgGroup | null {
  try {
    return JSON.parse(localStorage.getItem(CHAT_KEY) ?? "null") as TgGroup | null;
  } catch {
    return null;
  }
}
export function saveGroup(g: TgGroup | null) {
  if (g) localStorage.setItem(CHAT_KEY, JSON.stringify(g));
  else localStorage.removeItem(CHAT_KEY);
}
