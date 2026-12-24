import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AnswerProblem, ID } from "@/data/types";

/** Oʻqituvchi vazifasi: uy vazifasi, test yoki nazorat ishi (kalit bilan) */
export type TaskKind = "homework" | "test" | "control";
/** written — daftarda yechiladigan misollar; test — variantli (kalit); template — doirachali blank (skaner) */
export type TaskFormat = "written" | "test" | "template";

export interface TeacherTask {
  id: ID;
  kind: TaskKind;
  format: TaskFormat;
  class_id: ID;
  title: string;
  /** qaysi misollar olingani ("3, 5, 7–10") */
  which?: string;
  problems: AnswerProblem[];
  question_count: number;
  test_key: Record<string, string>;
  /** shablonli test: blank (OMR) id si */
  omr_test_id?: ID;
  /** savollardan tuzilgan qogʻoz (variantlari bilan) */
  paper_id?: ID;
  created_at: string;
  updated_at: string;
  sent_at?: string;
  /** tekshiruvlar (lokal AI topshiriqlari) */
  job_ids: ID[];
}

/** Orqada ketayotgan (yoki tugagan) tekshiruv — "Kutilayotganlar" boʻlimi */
export interface PendingCheck {
  job_id: ID;
  task_id?: ID;
  title: string;
  class_name: string;
  started_at: string;
  /** tugagani haqida xabar berildi */
  notified: boolean;
  finished?: boolean;
  failed?: boolean;
  /** nechta rasm tekshirilmoqda */
  photos?: number;
  class_id?: ID;
}

interface TaskState {
  tasks: TeacherTask[];
  pending: PendingCheck[];
  save: (t: Omit<TeacherTask, "id" | "created_at" | "updated_at" | "job_ids"> & Partial<Pick<TeacherTask, "id" | "job_ids">>) => TeacherTask;
  remove: (id: ID) => TeacherTask | undefined;
  restore: (t: TeacherTask) => void;
  markSent: (id: ID) => void;
  addPending: (p: Omit<PendingCheck, "notified">) => void;
  updatePending: (jobId: ID, p: Partial<PendingCheck>) => void;
  hidePending: (jobId: ID) => void;
}

const now = () => new Date().toISOString();

export const useTasks = create<TaskState>()(
  persist(
    (set, get) => ({
      tasks: [],
      pending: [],
      save: (input) => {
        const old = input.id ? get().tasks.find((x) => x.id === input.id) : undefined;
        const task: TeacherTask = old
          ? { ...old, ...input, id: old.id, updated_at: now() }
          : { ...input, id: `task-${Date.now().toString(36)}`, job_ids: input.job_ids ?? [], created_at: now(), updated_at: now() };
        set((s) => ({ tasks: old ? s.tasks.map((x) => (x.id === task.id ? task : x)) : [task, ...s.tasks] }));
        return task;
      },
      remove: (id) => {
        const t = get().tasks.find((x) => x.id === id);
        set((s) => ({ tasks: s.tasks.filter((x) => x.id !== id) }));
        return t;
      },
      restore: (t) => set((s) => ({ tasks: [t, ...s.tasks.filter((x) => x.id !== t.id)] })),
      markSent: (id) => set((s) => ({ tasks: s.tasks.map((x) => (x.id === id ? { ...x, sent_at: now() } : x)) })),
      addPending: (p) =>
        set((s) => ({
          pending: [{ ...p, notified: false }, ...s.pending.filter((x) => x.job_id !== p.job_id)],
          tasks: p.task_id ? s.tasks.map((x) => (x.id === p.task_id ? { ...x, job_ids: [p.job_id, ...x.job_ids] } : x)) : s.tasks,
        })),
      updatePending: (jobId, p) => set((s) => ({ pending: s.pending.map((x) => (x.job_id === jobId ? { ...x, ...p } : x)) })),
      hidePending: (jobId) => set((s) => ({ pending: s.pending.filter((x) => x.job_id !== jobId) })),
    }),
    { name: "sc-teacher-tasks", storage: createJSONStorage(() => localStorage), partialize: ({ tasks, pending }) => ({ tasks, pending }) },
  ),
);

/** kalit javobidan $…$ belgilarini olib tashlash (backend oddiy matn kutadi) */
export const plainAnswer = (s: string) => s.replace(/\$/g, "").trim();

export const OPTIONS = ["A", "B", "C", "D"];
