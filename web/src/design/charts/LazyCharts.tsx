import { lazy, Suspense, type ComponentProps } from "react";
import { Skeleton } from "@/design/ui/Skeleton";

const load = () => import("./Charts");
const TopicBarsL = lazy(() => load().then((m) => ({ default: m.TopicBars })));
const StatusDonutL = lazy(() => load().then((m) => ({ default: m.StatusDonut })));
const DayBarsL = lazy(() => load().then((m) => ({ default: m.DayBars })));
const ScoreAreaL = lazy(() => load().then((m) => ({ default: m.ScoreArea })));

const Fallback = () => <Skeleton className="size-full" />;

export function TopicBars(p: ComponentProps<typeof TopicBarsL>) {
  return <Suspense fallback={<Fallback />}><TopicBarsL {...p} /></Suspense>;
}
export function StatusDonut(p: ComponentProps<typeof StatusDonutL>) {
  return <Suspense fallback={<Fallback />}><StatusDonutL {...p} /></Suspense>;
}
export function DayBars(p: ComponentProps<typeof DayBarsL>) {
  return <Suspense fallback={<Fallback />}><DayBarsL {...p} /></Suspense>;
}
export function ScoreArea(p: ComponentProps<typeof ScoreAreaL>) {
  return <Suspense fallback={<Fallback />}><ScoreAreaL {...p} /></Suspense>;
}
