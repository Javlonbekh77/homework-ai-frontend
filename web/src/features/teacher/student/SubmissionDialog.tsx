import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { AlertTriangle, Check, HelpCircle, X, Clock3 } from "lucide-react";
import { api } from "@/data/api";
import { Dialog } from "@/design/ui/Dialog";
import { Badge } from "@/design/ui/Badge";
import { Skeleton } from "@/design/ui/Skeleton";
import { toast } from "@/design/ui/Toast";
import { NotebookSvg, notebookLines } from "@/design/Notebook";
import { PagePhotos } from "@/design/PagePhotos";
import { cn } from "@/design/ui/cn";
import type { ProblemStatus } from "@/data/types";
import { dateTime } from "../shared/bits";
import { t } from "@/i18n";

const s = t.teacher.sub;
const statusIcon: Record<ProblemStatus, { icon: typeof Check; cls: string }> = {
  correct: { icon: Check, cls: "bg-success-soft text-success-ink" },
  incorrect: { icon: X, cls: "bg-ember-soft text-ember-ink" },
  uncertain: { icon: HelpCircle, cls: "bg-gold-soft text-gold-ink" },
  missing: { icon: HelpCircle, cls: "bg-surface-2 text-muted" },
};

/** Topshirilgan ish: daftar surati + belgilar, oʻng tomonda misollar va baho */
export function SubmissionDialog({ id, onOpenChange }: { id: string | null; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["submission", id], queryFn: () => api.getSubmission(id!), enabled: !!id });
  const [score, setScore] = useState<number | null>(null);
  useEffect(() => setScore(data?.score ?? null), [data]);

  const firstErr = data?.problems.findIndex((p) => p.status === "incorrect") ?? -1;

  const changeScore = async (v: number) => {
    if (!data) return;
    const prev = score;
    setScore(v);
    await api.updateSubmissionScore(data.id, v);
    void qc.invalidateQueries({ queryKey: ["student"] });
    toast.success(s.scoreSaved, { onUndo: () => { if (prev) { setScore(prev); void api.updateSubmissionScore(data.id, prev); } } });
  };

  return (
    <Dialog open={!!id} onOpenChange={onOpenChange} size="xl" title={data?.homework_title ?? s.title} description={data ? `${data.student_name} · ${dateTime(data.submitted_at)}` : undefined}>
      {isLoading || !data ? (
        <div className="grid gap-4 pb-4 md:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
      ) : (
        <div className="grid gap-5 pb-4 md:grid-cols-[1.1fr_1fr]">
          <div className="overflow-hidden rounded-[18px] border border-border shadow-soft">
            {data.page_urls?.length ? (
              <PagePhotos urls={data.page_urls} />
            ) : (
              <NotebookSvg lines={notebookLines(data.problems)} seed={data.image_seed} firstErrorIndex={firstErr >= 0 ? firstErr : undefined} title={data.homework_title.split(":")[0]} className="h-auto w-full" />
            )}
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-[18px] bg-surface-2 p-4">
              <div>
                <p className="text-sm text-muted">{s.score}</p>
                <p className="font-display text-4xl font-bold tnum">{score ?? "—"}</p>
              </div>
              <div role="radiogroup" aria-label={s.changeScore} className="flex gap-1.5">
                {[2, 3, 4, 5].map((v) => (
                  <motion.button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={score === v}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => void changeScore(v)}
                    className={cn("grid size-11 place-items-center rounded-[12px] font-display text-lg font-bold", score === v ? "bg-primary-fill text-on-primary" : "bg-surface hover:bg-surface-3")}
                  >
                    {v}
                  </motion.button>
                ))}
              </div>
            </div>
            {data.late && <Badge tone="gold" icon={<Clock3 className="size-3" />}>{s.late}</Badge>}
            <div>
              <p className="mb-2 text-sm font-semibold">{s.problems}</p>
              <ul className="space-y-2">
                {data.problems.map((p, i) => {
                  const st = statusIcon[p.status];
                  return (
                    <li key={p.problem_number} className={cn("rounded-[14px] border p-3", i === firstErr ? "border-ember/50 bg-ember-soft/40" : "border-border")}>
                      <div className="flex items-center gap-3">
                        <span className={cn("grid size-8 place-items-center rounded-full", st.cls)}><st.icon className="size-4" /></span>
                        <span className="font-display text-sm font-bold">{p.problem_number}.</span>
                        <span className="flex-1 text-sm tnum">
                          {s.student}: <b>{p.student_answer}</b>
                          {p.status !== "correct" && <span className="text-muted"> · {s.expected}: {p.expected_answer}</span>}
                        </span>
                        <Badge size="sm" tone={p.status === "correct" ? "success" : p.status === "incorrect" ? "ember" : "gold"}>{s.status[p.status]}</Badge>
                      </div>
                      {i === firstErr && p.errors[0] && (
                        <div className="mt-2.5 flex gap-2 rounded-[10px] bg-surface p-2.5 text-sm">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-ember" />
                          <div>
                            <p className="font-semibold">{s.firstError}: <span className="font-mono text-xs">{p.errors[0].step}</span></p>
                            <p className="text-muted">{p.errors[0].description}</p>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="rounded-[14px] bg-info-soft/60 p-3 text-sm">
              <p className="font-semibold text-info-ink">{s.feedback}</p>
              <p className="mt-0.5">{data.general_feedback}</p>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
