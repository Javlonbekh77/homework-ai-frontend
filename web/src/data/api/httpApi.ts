import type { Api } from "./Api";

/**
 * Backend ulanganda shu fayl toʻldiriladi. Ekranlar oʻzgarmaydi.
 *
 * Mos endpointlar (backend/app/api):
 *  - signIn           → POST /api/auth/telegram { init_data }
 *  - getClasses       → GET  /api/classes/
 *  - createClass      → POST /api/classes/ { name, subject }
 *  - getClassStudents → GET  /api/classes/{id}/students
 *  - getTeacherDashboard → GET /api/teacher/dashboard
 *  - analyzeSource    → POST /api/homeworks/{id}/analyze-source (multipart)
 *  - publishHomework  → POST /api/homeworks + approve-answer-key + publish
 *  - getReviewQueue   → GET  /api/homework-reviews/uncertain
 *  - reviewItem       → POST /api/homework-reviews/uncertain/{submission}/problems/{index}
 *  - getQuestions     → GET  /api/question-bank/questions
 *  - generateVariant  → POST /api/question-bank/questions/{id}/generate-variant
 *  - getStudentTasks  → GET  /api/student/homeworks
 *  - submitTask       → POST /api/homeworks/{id}/submit (multipart)
 *  - sendTutorMessage → POST /api/student/tutor/chat
 *  - getClassAiSummary → POST /api/tutor/class-summary
 * Barcha soʻrovlarga `x-user-id` sarlavhasi qoʻshiladi.
 */

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

export async function http<T>(path: string, init: RequestInit & { userId?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.userId) headers.set("x-user-id", init.userId);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(typeof data?.detail === "string" ? data.detail : `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Hozircha mavjud emas: `createHttpApi` toʻliq yozilganda index.ts da almashtiriladi. */
export function createHttpApi(): Partial<Api> {
  return {};
}
