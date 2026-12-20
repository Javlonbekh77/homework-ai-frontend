import { cn } from "./cn";
import { t } from "@/i18n";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-[12px]", className)} aria-hidden />;
}

export function SkeletonCard({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("card p-5", className)} role="status" aria-label={t.common.loading}>
      <Skeleton className="mb-4 h-5 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn("mb-2.5 h-3.5", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function SkeletonPage() {
  return (
    <div className="space-y-4" role="status" aria-label={t.common.loading}>
      <Skeleton className="h-9 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-[20px]" />
        ))}
      </div>
      <SkeletonCard lines={5} />
      <SkeletonCard lines={3} />
    </div>
  );
}
