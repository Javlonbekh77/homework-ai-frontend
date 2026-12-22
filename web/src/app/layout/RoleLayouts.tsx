import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { ClipboardCheck, Dumbbell, Hourglass, Home, Library, ListChecks, MessageCircleHeart, Upload, UserRound, Users } from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import { PendingWatcher } from "@/features/teacher/tasks/PendingPage";
import { useTasks } from "@/features/teacher/tasks/taskStore";
import { useUi } from "@/app/store";
import { t } from "@/i18n";
import type { Role } from "@/data/types";

/** Demo: URL orqali kirilsa rol avtomatik moslanadi */
export function useEnsureRole(role: Role) {
  const current = useUi((s) => s.role);
  const signedIn = useUi((s) => s.signedIn);
  useEffect(() => {
    if (current !== role) useUi.getState().setRole(role);
    if (!signedIn) useUi.getState().signIn();
  }, [current, signedIn, role]);
}

export function TeacherLayout() {
  useEnsureRole("teacher");
  const running = useTasks((s) => s.pending.filter((p) => !p.finished).length);
  const items: NavItem[] = [
    { to: "/teacher", label: t.nav.home, icon: Home, end: true },
    { to: "/teacher/classes", label: t.nav.classes, icon: Users },
    { to: "/teacher/check", label: t.nav.check, icon: ClipboardCheck, center: true },
    { to: "/teacher/pending", label: t.nav.pending, icon: Hourglass, badge: running || undefined },
    { to: "/teacher/bank", label: t.nav.bank, icon: Library },
    { to: "/teacher/profile", label: t.nav.profile, icon: UserRound },
  ];
  // telefonda pastki menyu 5 ta: Bosh · Sinflar · Tekshirish · Kutilayotganlar · Profil (Savollar bazasi — qidiruv orqali)
  return (
    <>
      <PendingWatcher />
      <AppShell role="teacher" sidebar items={items} mobileItems={items.filter((i) => i.to !== "/teacher/bank")} userName="Dilnoza Karimova" profileHref="/teacher/profile" />
    </>
  );
}

/** Repetitor doskasi: telefon boʻsh turganda kodini oldindan yuklab qoʻyamiz — bosilganda darhol ochiladi */
function usePrefetchTutor() {
  useEffect(() => {
    const run = () => {
      void import("@/features/tutor/TutorWorld");
      void import("@/features/tutor/TutorHome");
      void import("@/features/tutor/LessonPage");
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(run);
    else window.setTimeout(run, 2500);
  }, []);
}

export function StudentLayout() {
  useEnsureRole("student");
  usePrefetchTutor();
  const items: NavItem[] = [
    { to: "/student", label: t.nav.home, icon: Home, end: true },
    { to: "/student/tasks", label: t.nav.tasks, icon: ListChecks },
    { to: "/student/submit", label: t.nav.submit, icon: Upload, center: true },
    { to: "/student/practice", label: t.nav.practice, icon: Dumbbell },
    { to: "/student/tutor", label: t.nav.tutor, icon: MessageCircleHeart },
  ];
  return <AppShell role="student" items={items} userName="Madina Yusupova" profileHref="/student/profile" streak={12} />;
}

export function ParentLayout() {
  useEnsureRole("parent");
  return <AppShell role="parent" items={[]} userName="Gulnora Yusupova" />;
}

export function RoleHome() {
  const role = useUi((s) => s.role);
  return <Navigate to={`/${role}`} replace />;
}
