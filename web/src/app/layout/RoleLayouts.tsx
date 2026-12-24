import { useEffect, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ClipboardCheck, Dumbbell, Hourglass, Home, Library, ListChecks, MessageCircleHeart, Upload, UserRound, Users } from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import { PendingWatcher } from "@/features/teacher/tasks/PendingPage";
import { useTasks } from "@/features/teacher/tasks/taskStore";
import { useUi } from "@/app/store";
import { t } from "@/i18n";
import type { Role } from "@/data/types";
import { CLOUD } from "@/data/cloud/config";
import { useSession } from "@/data/cloud/session";
import { DEMO } from "@/data/demo";

/** Ilova yopiq: faqat demo hisob yoki kirgan foydalanuvchi oʻtadi. `role` berilsa — faqat shu rol. */
export function Gate({ role, children }: { role?: Role; children: ReactNode }) {
  const s = useSession();
  const at = useLocation();
  if (DEMO) return children;
  const login = <Navigate to={`/login?next=${encodeURIComponent(at.pathname + at.search)}`} replace />;
  if (!CLOUD) return login;
  if (s.status === "loading") return <div className="grid min-h-dvh place-items-center text-muted">…</div>;
  if (s.status === "out") return login;
  if (!role) return children;
  if (!s.role) return <Navigate to="/role" replace />;
  if (s.role !== role) return <Navigate to={`/${s.role}`} replace />;
  return children;
}

/** Ekrandagi ism: bulutda haqiqiy, demo'da namunaviy */
function useName(demo: string) {
  const name = useSession((s) => s.name);
  return CLOUD ? name || "…" : demo;
}

/** Demo: URL orqali kirilsa rol avtomatik moslanadi */
export function useEnsureRole(role: Role) {
  const current = useUi((s) => s.role);
  useEffect(() => {
    if (current !== role) useUi.getState().setRole(role);
  }, [current, role]);
}

export function TeacherLayout() {
  useEnsureRole("teacher");
  const running = useTasks((s) => s.pending.filter((p) => !p.finished).length);
  const name = useName("Dilnoza Karimova");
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
    <Gate role="teacher">
      <PendingWatcher />
      <AppShell role="teacher" sidebar items={items} mobileItems={items.filter((i) => i.to !== "/teacher/bank")} userName={name} profileHref="/teacher/profile" />
    </Gate>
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
  const name = useName("Madina Yusupova");
  const items: NavItem[] = [
    { to: "/student", label: t.nav.home, icon: Home, end: true },
    { to: "/student/tasks", label: t.nav.tasks, icon: ListChecks },
    { to: "/student/submit", label: t.nav.submit, icon: Upload, center: true },
    { to: "/student/practice", label: t.nav.practice, icon: Dumbbell },
    { to: "/student/tutor", label: t.nav.tutor, icon: MessageCircleHeart },
  ];
  return (
    <Gate role="student">
      <AppShell role="student" items={items} userName={name} profileHref="/student/profile" streak={CLOUD ? 0 : 12} />
    </Gate>
  );
}

export function ParentLayout() {
  useEnsureRole("parent");
  const name = useName("Gulnora Yusupova");
  return (
    <Gate role="parent">
      <AppShell role="parent" items={[]} userName={name} />
    </Gate>
  );
}

export function RoleHome() {
  const role = useUi((s) => s.role);
  const cloud = useSession();
  if (DEMO) return <Navigate to={`/${role}`} replace />;
  if (CLOUD && cloud.status === "loading") return null;
  if (!CLOUD || cloud.status === "out") return <Navigate to="/welcome" replace />;
  return <Navigate to={cloud.role ? `/${cloud.role}` : "/role"} replace />;
}
