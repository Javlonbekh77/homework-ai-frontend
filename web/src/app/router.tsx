import { createBrowserRouter, Navigate, Outlet, useRouteError } from "react-router-dom";
import { lazy, Suspense, type ComponentType } from "react";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { t } from "@/i18n";
import type { Role } from "@/data/types";
import { api } from "@/data/api";
import { qk } from "@/data/hooks";
import { queryClient } from "./queryClient";

/** Sahifa kodi yuklanayotganda maʼlumotni ham parallel soʻray boshlaymiz (LCP tezroq) */
const prefetch = (key: readonly unknown[], fn: () => Promise<unknown>) => () => {
  void queryClient.prefetchQuery({ queryKey: key, queryFn: fn });
  return null;
};
import { useUi } from "./store";
import { ParentLayout, StudentLayout, TeacherLayout } from "./layout/RoleLayouts";

/** Sahifalar lazy-load qilinadi */
function L(load: () => Promise<{ default: ComponentType }>) {
  const C = lazy(load);
  return (
    <Suspense fallback={<SkeletonPage />}>
      <C />
    </Suspense>
  );
}

function RouteError() {
  const err = useRouteError();
  console.error(err);
  return (
    <div className="mx-auto max-w-lg p-6 pt-20">
      <ErrorState onRetry={() => window.location.reload()} />
    </div>
  );
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg p-6 pt-20 text-center">
      <EmptyState mood="thinking" title={<><b className="font-display text-lg">{t.common.notFoundTitle}</b><br /><span className="text-muted">{t.common.notFoundBody}</span></>} action={t.common.toHome} onAction={() => (window.location.href = "/")} />
    </div>
  );
}

function RootRedirect() {
  const { signedIn, role } = useUi.getState();
  if (!signedIn) return <Navigate to="/welcome" replace />;
  return <Navigate to={`/${role}`} replace />;
}

const NotificationsPage = lazy(() => import("@/features/notifications/NotificationsPage"));
function RoleNotifications({ role }: { role: Role }) {
  return (
    <Suspense fallback={<SkeletonPage />}>
      <NotificationsPage role={role} />
    </Suspense>
  );
}

export const router = createBrowserRouter([
  {
    element: <Outlet />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <RootRedirect /> },
      { path: "design", element: L(() => import("@/features/design/DesignPage")) },
      // Sinov laboratoriyasi: menyuda yoʻq, parol bilan kiriladi (backend: /api/lab/omr)
      { path: "lab/omr", element: L(() => import("@/features/lab/omr/OmrLabPage")) },
      // Test blanki skaneri: kirishsiz ham ochiladi (telefondan tez sinash uchun); test QR orqali topiladi
      { path: "scan", element: L(() => import("@/features/omr-sheet/scan/SheetScanPage")) },
      { path: "welcome", element: L(() => import("@/features/auth/WelcomePage")) },
      { path: "login", element: L(() => import("@/features/auth/LoginPage")) },
      { path: "role", element: L(() => import("@/features/auth/RolePage")) },
      { path: "survey/teacher/result", element: L(() => import("@/features/auth/TeacherResultPage")) },
      { path: "survey/:who", element: L(() => import("@/features/auth/SurveyPage")) },
      { path: "pricing", element: L(() => import("@/features/billing/PricingPage")) },
      { path: "onboarding/class", element: L(() => import("@/features/auth/OnboardingClassPage")) },
      { path: "onboarding/join", element: L(() => import("@/features/auth/JoinClassPage")) },
      { path: "join/:code", element: L(() => import("@/features/auth/JoinClassPage")) },
      { path: "onboarding/parent", element: L(() => import("@/features/auth/ParentLinkPage")) },
      {
        path: "teacher",
        element: <TeacherLayout />,
        children: [
          { index: true, loader: prefetch(qk.dashboard, api.getTeacherDashboard), element: L(() => import("@/features/teacher/dashboard/DashboardPage")) },
          { path: "classes", element: L(() => import("@/features/teacher/classes/ClassesPage")) },
          { path: "classes/:id", element: L(() => import("@/features/teacher/classes/ClassPage")) },
          { path: "students/:id", element: L(() => import("@/features/teacher/student/StudentProfilePage")) },
          // "Vazifa berish" -> "Tekshirish": eski havolalar yangi boʻlimga
          { path: "assign", element: <Navigate to="/teacher/check" replace /> },
          { path: "check", element: L(() => import("@/features/teacher/tasks/CheckHubPage")) },
          { path: "check/homework", element: L(() => import("@/features/teacher/tasks/CheckHubPage").then((m) => ({ default: m.HomeworkClassesPage }))) },
          { path: "check/homework/:classId", element: L(() => import("@/features/teacher/tasks/CheckHubPage").then((m) => ({ default: m.HomeworkListPage }))) },
          { path: "check/test", element: L(() => import("@/features/teacher/tasks/CheckHubPage").then((m) => ({ default: m.TestListPage }))) },
          { path: "check/control", element: L(() => import("@/features/teacher/tasks/CheckHubPage").then((m) => ({ default: m.ControlListPage }))) },
          { path: "tasks/new", element: L(() => import("@/features/teacher/tasks/TaskEditorPage")) },
          { path: "tasks/:id/edit", element: L(() => import("@/features/teacher/tasks/TaskEditorPage")) },
          { path: "tasks/:id/check", element: L(() => import("@/features/teacher/tasks/CheckRunPage")) },
          { path: "pending", element: L(() => import("@/features/teacher/tasks/PendingPage")) },
          { path: "checking/:id", element: L(() => import("@/features/teacher/checking/CheckingPage")) },
          { path: "review", element: L(() => import("@/features/teacher/review/ReviewPage")) },
          { path: "bank", element: L(() => import("@/features/teacher/bank/BankPage")) },
          { path: "tests", element: <Navigate to="/teacher/check/test" replace /> },
          { path: "tests/new", element: L(() => import("@/features/teacher/tests/BlankBuilderPage")) },
          { path: "tests/:id", element: L(() => import("@/features/teacher/tests/BlankBuilderPage")) },
          { path: "tests/:id/scan", element: L(() => import("@/features/omr-sheet/scan/SheetScanPage")) },
          { path: "profile", element: L(() => import("@/features/teacher/profile/TeacherProfilePage")) },
          { path: "notifications", element: <RoleNotifications role="teacher" /> },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        // Uchqun doskasi — alohida "olam" (ilova menyusiz, butun ekran)
        path: "student/tutor",
        element: L(() => import("@/features/tutor/TutorWorld")),
        children: [
          { index: true, element: L(() => import("@/features/tutor/TutorHome")) },
          { path: ":id", element: L(() => import("@/features/tutor/LessonPage")) },
        ],
      },
      {
        path: "student",
        element: <StudentLayout />,
        children: [
          { index: true, loader: prefetch(qk.studentHome, api.getStudentHome), element: L(() => import("@/features/student/home/StudentHomePage")) },
          { path: "tasks", element: L(() => import("@/features/student/tasks/TasksPage")) },
          { path: "tasks/:id", element: L(() => import("@/features/student/tasks/TaskDetailPage")) },
          { path: "submit", element: L(() => import("@/features/student/submit/SubmitPage")) },
          { path: "submit/:id", element: L(() => import("@/features/student/submit/SubmitPage")) },
          { path: "results/:id", element: L(() => import("@/features/student/result/ResultPage")) },
          { path: "practice", element: L(() => import("@/features/student/practice/PracticePage")) },
          { path: "profile", element: L(() => import("@/features/student/profile/StudentProfilePage")) },
          { path: "tutor/chat", element: L(() => import("@/features/student/tutor/TutorPage")) },
          { path: "notifications", element: <RoleNotifications role="student" /> },
          { path: "*", element: <NotFound /> },
        ],
      },
      {
        path: "parent",
        element: <ParentLayout />,
        children: [
          { index: true, loader: prefetch(["parentChildren"], api.getParentChildren), element: L(() => import("@/features/parent/ParentPage")) },
          { path: "notifications", element: <RoleNotifications role="parent" /> },
          { path: "*", element: <NotFound /> },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
