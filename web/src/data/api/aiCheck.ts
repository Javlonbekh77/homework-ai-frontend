/**
 * Lokal AI (oʻqituvchi kompyuteridagi Ollama + Qwen2.5-VL) bilan tekshiruvlar — haqiqiy backend: /api/ai/*.
 * Shablonli (doirachali blank) testlar bu yerda emas: ular /scan (OpenCV) orqali.
 *
 * Server: oʻqituvchi kompyuterining manzili — avtomatik (aiEndpoint) yoki `?ai=https://…` havolasidan (labOmr.aiApiBase),
 * boʻlmasa VITE_API_BASE_URL yoki skaner serveri.
 */
import type { AnswerProblem, EvaluatedProblem, JobPage } from "../types";
import { aiApiBase } from "./labOmr";
import { aiReady, discoverAi } from "./aiEndpoint";
import { omrApiBase } from "./omrSheet";

const PW_KEY = "sc-lab-pw";
const MAX_SIDE = 1600; // model 1280 px da oʻqiydi: kattasini yuborish shart emas (tunnel orqali tezroq)

export const aiBase = () => aiApiBase() ?? (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? omrApiBase();
/** ekranda koʻrsatish uchun: qaysi serverga ulanadi */
export const aiServerLabel = () => aiBase().replace(/^https?:\/\//, "").replace(/\/api$/, "");

export class AiError extends Error {
  constructor(
    message: string,
    /** 0 — aloqa yoʻq, 503 — lokal AI ishlamayapti */
    readonly status: number,
  ) {
    super(message);
  }
}

/** Rasmni EXIF burilishi bilan JPEG ga, uzun tomoni 1600 px gacha */
export async function toAiJpeg(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.88));
  } catch {
    return file; // brauzer oʻqiy olmasa (masalan HEIC) — asl fayl, server oʻzi hal qiladi
  }
}

export async function aiCall<T>(path: string, init: RequestInit = {}): Promise<T> {
  return call<T>(path, init);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const pw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(PW_KEY) : null;
  if (pw) headers.set("X-Lab-Password", pw);
  await aiReady;
  let res: Response;
  try {
    res = await fetch(`${aiBase()}/ai${path}`, { ...init, headers });
  } catch {
    // kompyuter qayta ishga tushgan boʻlsa — yangi manzil: bir marta qayta urinamiz
    if (!(await discoverAi(true))) throw new AiError("network", 0);
    try {
      res = await fetch(`${aiBase()}/ai${path}`, { ...init, headers });
    } catch {
      throw new AiError("network", 0);
    }
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new AiError(typeof data?.detail === "string" ? data.detail : `HTTP ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}

async function form(fields: Record<string, string | undefined>, files: [string, Blob][]): Promise<FormData> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, v);
  for (const [i, [name, f]] of files.entries()) fd.append(name, await toAiJpeg(f), `img-${i}.jpg`);
  return fd;
}

export type AiStatus = { ok: boolean; model: string; busy: boolean; jobs_running: number; error?: string };
export type TestRead = { answers: Record<string, string | null>; uncertain: string[]; raw: string[]; ms: number };
export type WrittenCheck = {
  model: string;
  ms: number;
  lines: string[];
  problems: EvaluatedProblem[];
  total_problems: number;
  correct_count: number;
  incorrect_count: number;
  missing_count: number;
  uncertain_count: number;
  percent: number;
  score: number | null;
  general_feedback: string;
};
export type AiJobResult = {
  student_id: string;
  student_name: string;
  score: number;
  correct: number;
  total: number;
  uncertain: number;
  percent: number;
  error?: string;
  pages?: JobPage[];
  detail: ({ question: string; expected: string; answer: string; status: string } | EvaluatedProblem)[];
};
export type AiJob = {
  id: string;
  title: string;
  class_name: string;
  kind: "test" | "control";
  done: number;
  total: number;
  stage: 0 | 1 | 2 | 3;
  eta_minutes: number;
  started_at: string;
  error: string | null;
  results?: AiJobResult[];
};

const JOBS_KEY = "sc-ai-jobs";
function loadJobs(): Record<string, AiJob> {
  try {
    return JSON.parse(localStorage.getItem(JOBS_KEY) ?? "{}") as Record<string, AiJob>;
  } catch {
    return {};
  }
}
function saveJob(j: AiJob) {
  const all = loadJobs();
  if (all[j.id]?.done === j.done) return;
  all[j.id] = j;
  // oxirgi 60 ta tekshiruv
  const keep = Object.values(all).sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, 60);
  try {
    localStorage.setItem(JOBS_KEY, JSON.stringify(Object.fromEntries(keep.map((x) => [x.id, x]))));
  } catch {
    /* xotira toʻlgan — saqlanmaydi */
  }
}

export const aiCheck = {
  status: () => call<AiStatus>("/status"),
  /** darslik/varaq sahifalari -> misollar va javob kaliti */
  analyzeSource: async (pages: Blob[], instruction = "") =>
    call<{ problems: AnswerProblem[]; ms: number }>("/analyze-source", { method: "POST", body: await form({ instruction }, pages.map((p) => ["images", p])) }),
  /** savollar varagʻidan test kaliti (oʻqituvchi tasdiqlaydi) */
  solveTestKey: async (pages: Blob[], questionCount: number) =>
    call<{ key: Record<string, string> }>("/test/key", { method: "POST", body: await form({ question_count: String(questionCount) }, pages.map((p) => ["images", p])) }),
  readTest: async (image: Blob, questionCount?: number) =>
    call<TestRead>("/test/read", { method: "POST", body: await form({ question_count: questionCount ? String(questionCount) : undefined }, [["image", image]]) }),
  /** daftardagi yechimlar; key boʻlsa yakuniy javoblar kalit bilan solishtiriladi */
  written: async (image: Blob, key?: { problem_number: string; correct_answer: string }[]) =>
    call<WrittenCheck>("/written", { method: "POST", body: await form({ key: key?.length ? JSON.stringify(key) : undefined }, [["image", image]]) }),
  createJob: async (input: {
    kind: "test" | "control";
    title: string;
    class_name: string;
    students: { id: string; name: string; files: Blob[]; key?: unknown }[];
    answer_key?: Record<string, string> | { problem_number: string; correct_answer: string }[];
    question_count?: number;
  }) => {
    const sts = input.students.filter((s) => s.files.length);
    const fd = await form(
      {
        kind: input.kind,
        title: input.title,
        class_name: input.class_name,
        students: JSON.stringify(sts.map((s) => ({ id: s.id, name: s.name, files: s.files.length, key: s.key }))),
        answer_key: input.answer_key ? JSON.stringify(input.answer_key) : undefined,
        question_count: input.question_count ? String(input.question_count) : undefined,
      },
      sts.flatMap((s) => s.files.map((f) => ["files", f] as [string, Blob])),
    );
    return call<AiJob>("/jobs", { method: "POST", body: fd });
  },
  /** tayyor natija brauzerda ham saqlanadi: lokal AI server qayta ishga tushsa (xotira tozalanadi) baholar yoʻqolmaydi */
  getJob: async (id: string) => {
    try {
      const j = await call<AiJob>(`/jobs/${encodeURIComponent(id)}`);
      if (j.stage === 3) saveJob(j);
      return j;
    } catch (e) {
      const cached = loadJobs()[id];
      if (cached && e instanceof AiError && (e.status === 404 || e.status === 0)) return cached;
      if (e instanceof AiError && e.status === 404) throw new AiError("Natija serverda topilmadi (lokal AI qayta ishga tushgan). Ishlarni qayta yuklang.", 404);
      throw e;
    }
  },
  /** oʻquvchi sahifasi (model koʻrgan oʻlchamda) -> blob URL; belgilar shu rasm ustiga qoʻyiladi */
  pageImage: async (jobId: string, studentId: string, index: number) => {
    const headers = new Headers();
    const pw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(PW_KEY) : null;
    if (pw) headers.set("X-Lab-Password", pw);
    const res = await fetch(`${aiBase()}/ai/jobs/${encodeURIComponent(jobId)}/pages/${encodeURIComponent(studentId)}/${index}`, { headers }).catch(() => null);
    if (!res?.ok) throw new AiError(res ? `HTTP ${res.status}` : "network", res?.status ?? 0);
    return URL.createObjectURL(await res.blob());
  },
};

export const isAiJob = (id: string) => id.startsWith("ai-");
