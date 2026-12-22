import { useQuery } from "@tanstack/react-query";
import { Check, HelpCircle, X } from "lucide-react";
import { aiCheck } from "@/data/api/aiCheck";
import type { JobMark, JobPage } from "@/data/types";
import { Skeleton } from "@/design/ui/Skeleton";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const k = t.tasks;

const look: Record<string, { ring: string; dot: string; Icon: typeof Check }> = {
  correct: { ring: "border-success", dot: "bg-success", Icon: Check },
  incorrect: { ring: "border-ember", dot: "bg-ember", Icon: X },
  uncertain: { ring: "border-gold", dot: "bg-gold", Icon: HelpCircle },
};

function Mark({ m }: { m: JobMark }) {
  const st = look[m.status];
  if (!st) return null;
  const [x1, y1, x2, y2] = m.box;
  // oʻqituvchi kabi: belgi misol qatori oxirida; topilmasa raqamning oʻng yonida
  const [ax, ay] = m.at ?? [x2, (y1 + y2) / 2];
  return (
    <>
      {/* misol raqami atrofida yupqa halqa */}
      <span
        aria-hidden
        className={cn("pointer-events-none absolute rounded-full border-2 opacity-70", st.ring)}
        style={{ left: `calc(${x1 * 100}% - 3px)`, top: `calc(${y1 * 100}% - 3px)`, width: `calc(${(x2 - x1) * 100}% + 6px)`, height: `calc(${(y2 - y1) * 100}% + 6px)` }}
      />
      <span
        title={`${m.label}: ${k.legend[m.status] ?? m.status}`}
        className={cn("absolute grid -translate-y-1/2 place-items-center rounded-full text-white shadow-lg ring-2 ring-white", st.dot)}
        style={{ left: `calc(${ax * 100}% + 6px)`, top: `${ay * 100}%`, width: "clamp(22px, 4.2%, 40px)", aspectRatio: "1" }}
      >
        <st.Icon className="size-[70%]" strokeWidth={3.2} />
      </span>
    </>
  );
}

function PageView({ jobId, studentId, page, n }: { jobId: string; studentId: string; page: JobPage; n: number }) {
  const { data: url, isLoading, isError } = useQuery({
    queryKey: ["jobPage", jobId, studentId, page.index],
    queryFn: () => aiCheck.pageImage(jobId, studentId, page.index),
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });
  if (isLoading) return <Skeleton className="aspect-[3/4] w-full" />;
  if (isError || !url) return null;
  return (
    <figure>
      {n > 1 && <figcaption className="mb-1.5 text-sm font-semibold text-muted">{k.pageN(page.index + 1)}</figcaption>}
      <div className="relative overflow-hidden rounded-[14px] border border-border bg-surface-2">
        <img src={url} alt={k.pageN(page.index + 1)} className="block h-auto w-full" />
        {page.marks.map((m) => <Mark key={m.label} m={m} />)}
      </div>
      {page.marks.length === 0 && <p className="mt-1.5 text-sm text-muted">{k.markedNone}</p>}
    </figure>
  );
}

/** Oʻquvchi daftari: AI topgan misol joylarida toʻgʻri/notoʻgʻri belgilari */
export function MarkedPages({ jobId, studentId, pages }: { jobId: string; studentId: string; pages: JobPage[] }) {
  if (!pages.length) return null;
  return (
    <section className="mb-5">
      <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
        <b className="mr-auto font-display">{k.marked}</b>
        {(["correct", "incorrect", "uncertain"] as const).map((s) => {
          const L = look[s];
          return (
            <span key={s} className="flex items-center gap-1.5 text-muted">
              <span className={cn("grid size-5 place-items-center rounded-full text-white", L.dot)}><L.Icon className="size-3" strokeWidth={3} /></span>
              {k.legend[s]}
            </span>
          );
        })}
      </div>
      <div className="space-y-4">
        {pages.map((p) => <PageView key={p.index} jobId={jobId} studentId={studentId} page={p} n={pages.length} />)}
      </div>
    </section>
  );
}
