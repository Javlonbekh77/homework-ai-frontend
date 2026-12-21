import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { BookOpenCheck, ClipboardList, Dumbbell, Home, Library, ListChecks, MessageCircleHeart, NotebookPen, Upload, UserRound, Users } from "lucide-react";
import { AppShell, type NavItem } from "./AppShell";
import { useReviewQueue } from "@/data/hooks";
import { useUi } from "@/app/store";
import { t } from "@/i18n";
import type { Role } from "@/data/types";

/** Demo: URL orqali kirilsa rol avtomatik moslanadi */
function useEnsureRole(role: Role) {
  const current = useUi((s) => s.role);
  const signedIn = useUi((s) => s.signedIn);
  useEffect(() => {
    if (current !== role) useUi.getState().setRole(role);
    if (!signedIn) useUi.getState().signIn();
  }, [current, signedIn, role]);
}

export function TeacherLayout() {
  useEnsureRole("teacher");
  const { data: queue } = useReviewQueue();
  const items: NavItem[] = [
    { to: "/teacher", label: t.nav.home, icon: Home, end: true },
    { to: "/teacher/classes", label: t.nav.classes, icon: Users },
    { to: "/teacher/assign", label: t.nav.assign, icon: NotebookPen, center: true },
    { to: "/teacher/review", label: t.nav.review, icon: BookOpenCheck, badge: queue?.length },
    { to: "/teacher/tests", label: t.nav.tests, icon: ClipboardList },
    { to: "/teacher/bank", label: t.nav.bank, icon: Library },
    { to: "/teacher/profile", label: t.nav.profile, icon: UserRound },
  ];
  // telefonda pastki menyu 5 ta element: Bosh · Sinflar · Vazifa berish · Tekshirish kerak · Testlar
  // (Profil — yuqoridagi avatar, Savollar bazasi — qidiruv va profil orqali)
  return <AppShell role="teacher" sidebar items={items} mobileItems={items.filter((i) => i.to !== "/teacher/bank" && i.to !== "/teacher/profile")} userName="Dilnoza Karimova" profileHref="/teacher/profile" />;
}

export function StudentLayout() {
  useEnsureRole("student");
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
