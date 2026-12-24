import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Role, TeacherPlanId, StudentPlanId } from "@/data/types";
import { CLOUD } from "@/data/cloud/config";
import { cloudSignOut } from "@/data/cloud/session";
import { DEMO, leaveDemo } from "@/data/demo";

export type ThemeMode = "light" | "dark" | "system";

type SurveyAnswers = Record<string, string | number | string[] | undefined>;

interface UiState {
  theme: ThemeMode;
  role: Role;
  signedIn: boolean;
  sidebarCollapsed: boolean;
  sound: boolean;
  teacherPlan: TeacherPlanId;
  studentPlan: StudentPlanId;
  teacherSurvey: SurveyAnswers;
  studentSurvey: SurveyAnswers;
  dailyGoal: number;
  hideLeaderboard: boolean;
  pushPrefs: Record<string, boolean>;
  installDismissed: boolean;
  setTheme: (t: ThemeMode) => void;
  setRole: (r: Role) => void;
  signIn: () => void;
  signOut: () => void;
  toggleSidebar: () => void;
  setSound: (v: boolean) => void;
  setTeacherPlan: (p: TeacherPlanId) => void;
  setStudentPlan: (p: StudentPlanId) => void;
  setSurveyAnswer: (who: "teacher" | "student", key: string, value: SurveyAnswers[string]) => void;
  setDailyGoal: (m: number) => void;
  setHideLeaderboard: (v: boolean) => void;
  setPushPref: (k: string, v: boolean) => void;
  dismissInstall: () => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "light", // standart — yorugʻ fon (qorongʻi faqat foydalanuvchi tanlasa)
      role: "teacher",
      signedIn: false,
      sidebarCollapsed: false,
      sound: true,
      teacherPlan: "standard",
      studentPlan: "plus",
      teacherSurvey: {},
      studentSurvey: {},
      dailyGoal: 15,
      hideLeaderboard: false,
      pushPrefs: {},
      installDismissed: false,
      setTheme: (theme) => set({ theme }),
      setRole: (role) => set({ role }),
      signIn: () => set({ signedIn: true }),
      signOut: () => {
        set({ signedIn: false });
        if (DEMO) leaveDemo();
        else if (CLOUD) void import("./sync").then((m) => m.endSync()).finally(() => void cloudSignOut());
      },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSound: (sound) => set({ sound }),
      setTeacherPlan: (teacherPlan) => set({ teacherPlan }),
      setStudentPlan: (studentPlan) => set({ studentPlan }),
      setSurveyAnswer: (who, key, value) =>
        set((s) =>
          who === "teacher"
            ? { teacherSurvey: { ...s.teacherSurvey, [key]: value } }
            : { studentSurvey: { ...s.studentSurvey, [key]: value } },
        ),
      setDailyGoal: (dailyGoal) => set({ dailyGoal }),
      setHideLeaderboard: (hideLeaderboard) => set({ hideLeaderboard }),
      setPushPref: (k, v) => set((s) => ({ pushPrefs: { ...s.pushPrefs, [k]: v } })),
      dismissInstall: () => set({ installDismissed: true }),
    }),
    {
      name: "sc-ui",
      version: 1,
      // v0 da standart "system" edi: telefon qorongʻi rejimda boʻlsa sayt ham qorongʻi ochilardi
      migrate: (persisted, version) => {
        const st = (persisted ?? {}) as Partial<UiState>;
        if (version < 1 && (st.theme === "system" || !st.theme)) st.theme = "light";
        return st as UiState;
      },
    },
  ),
);

/** Tema: html.dark klassini boshqaradi va almashganda 200ms silliq oʻtish beradi. */
export function applyTheme(mode: ThemeMode, animate: boolean) {
  const root = document.documentElement;
  const dark =
    mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (animate) {
    root.classList.add("theme-anim");
    window.setTimeout(() => root.classList.remove("theme-anim"), 260);
  }
  root.classList.toggle("dark", dark);
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
  if (meta) meta.content = dark ? "#17110D" : "#FFF8EE";
}
