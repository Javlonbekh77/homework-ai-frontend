import { createBrowserRouter, Navigate, Outlet, useRouteError } from "react-router-dom";
import { lazy, Suspense, type ComponentType } from "react";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { t } from "@/i18n";
import { useUi } from "./store";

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
      { path: "*", element: <NotFound /> },
    ],
  },
]);
