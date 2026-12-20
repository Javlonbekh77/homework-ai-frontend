import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AnswerProblem, HomeworkKind, ID, Subject, TopicId } from "@/data/types";

/** Sehrgar holati: orqaga qaytganda ham saqlanadi (sessionStorage) */
export interface WizardState {
  kind: HomeworkKind | null;
  step: number;
  subject: Subject;
  classIds: ID[];
  topicId: TopicId | null;
  title: string;
  pages: number;
  pageNames: string[];
  keyMode: "ai" | "variants" | null;
  problems: AnswerProblem[];
  target: "class" | "students";
  studentIds: ID[];
  deadline: string;
  note: string;
  // test / nazorat
  checkClassId: ID | null;
  uploads: Record<ID, number>;
  testKeyMode: "ai" | "manual";
  questionCount: number;
  testKey: Record<string, string>;
  set: (p: Partial<WizardState>) => void;
  reset: (kind?: HomeworkKind | null) => void;
}

const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000);
  d.setHours(20, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T20:00`;
};

const initial = () => ({
  kind: null,
  step: 0,
  subject: "Matematika" as Subject,
  classIds: ["c-8b"],
  topicId: "fractions" as TopicId,
  title: "",
  pages: 0,
  pageNames: [],
  keyMode: null,
  problems: [],
  target: "class" as const,
  studentIds: [],
  deadline: tomorrow(),
  note: "",
  checkClassId: "c-8b",
  uploads: {},
  testKeyMode: "ai" as const,
  questionCount: 10,
  testKey: {},
});

export const useWizard = create<WizardState>()(
  persist(
    (set) => ({
      ...initial(),
      set: (p) => set(p),
      reset: (kind = null) => set({ ...initial(), kind }),
    }),
    { name: "sc-wizard", storage: createJSONStorage(() => sessionStorage), partialize: ({ set: _s, reset: _r, ...rest }) => rest },
  ),
);
