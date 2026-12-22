/**
 * Repetitor darslari: oʻquvchi bergan savollar va ularning holati.
 * Dars lokal AI'da (oʻqituvchi kompyuteri) orqa fonda tayyorlanadi; tayyor ssenariy shu yerda saqlanadi,
 * shuning uchun server qayta ishga tushsa ham dars yoʻqolmaydi.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Scenario } from "./scenario";
import { aiCall, toAiJpeg } from "@/data/api/aiCheck";

export type LessonStatus = "queued" | "reading" | "solving" | "drawing" | "ready" | "failed";
export const STAGES: LessonStatus[] = ["queued", "reading", "solving", "drawing", "ready"];

export type Lesson = {
  id: string;
  /** server ishining id si */
  job?: string;
  title: string;
  question: string;
  photo?: boolean;
  status: LessonStatus;
  problem_text?: string;
  scenario?: Scenario;
  error?: string;
  created_at: string;
  /** "Tushunmadim" / "Yana soʻrang" */
  parent?: { id: string; step?: number };
  seen?: boolean;
};

type State = {
  lessons: Lesson[];
  add: (l: Lesson) => void;
  update: (id: string, patch: Partial<Lesson>) => void;
  remove: (id: string) => void;
};

export const useLessons = create<State>()(
  persist(
    (set) => ({
      lessons: [],
      add: (l) => set((s) => ({ lessons: [l, ...s.lessons].slice(0, 60) })),
      update: (id, patch) => set((s) => ({ lessons: s.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
      remove: (id) => set((s) => ({ lessons: s.lessons.filter((l) => l.id !== id) })),
    }),
    { name: "sc-tutor-lessons", version: 1 },
  ),
);

/* ---------- lokal AI (backend: /api/ai/tutor) ---------- */

export type ServerLesson = {
  id: string;
  status: LessonStatus;
  problem_text?: string;
  scenario?: Scenario;
  error?: string;
  queue?: number;
};

export const tutorApi = {
  create: async (p: { text?: string; photo?: File | null; grade?: number; context?: string }) => {
    const form = new FormData();
    if (p.text) form.append("text", p.text);
    if (p.photo) form.append("image", await toAiJpeg(p.photo), "problem.jpg");
    if (p.grade) form.append("grade", String(p.grade));
    if (p.context) form.append("context", p.context);
    return aiCall<{ id: string }>("/tutor/lessons", { method: "POST", body: form });
  },
  get: (id: string) => aiCall<ServerLesson>(`/tutor/lessons/${encodeURIComponent(id)}`),
};

export const newLessonId = () => `L-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
