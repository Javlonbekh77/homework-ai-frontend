import { createBrowserRouter, Navigate, Outlet, useRouteError } from "react-router-dom";
import { lazy, Suspense, type ComponentType } from "react";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { t } from "@/i18n";
import { useUi } from "./store";
import { TeacherLayout } from "./layout/RoleLayouts";

/** Sahifalar lazy-load qilinadi */
function L(load: () => Promise<{ default: ComponentType }>) {
  const C = lazy(load);
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl p-6"><SkeletonPage /></div>}>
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

export const router = createBrowserRouter([
  {
    element: <Outlet />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <RootRedirect /> },
      { path: "design", element: L(() => import("@/features/design/DesignPage")) },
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
          { index: true, element: L(() => import("@/features/teacher/dashboard/DashboardPage")) },
          { path: "classes", element: L(() => import("@/features/teacher/classes/ClassesPage")) },
          { path: "classes/:id", element: L(() => import("@/features/teacher/classes/ClassPage")) },
          { path: "students/:id", element: L(() => import("@/features/teacher/student/StudentProfilePage")) },
          { path: "*", element: <NotFound /> },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
