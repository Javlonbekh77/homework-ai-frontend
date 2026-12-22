import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { AlertTriangle, Download, Zap } from "lucide-react";
import { api } from "@/data/api";
import { useUi } from "@/app/store";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { ProgressBar } from "@/design/ui/Progress";
import { Skeleton, SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { celebrate } from "@/design/confetti";
import { toast } from "@/design/ui/Toast";
import { JobStages, PageHeader, ScorePill } from "../shared/bits";
import { Dialog } from "@/design/ui/Dialog";
import { isAiJob } from "@/data/api/aiCheck";
import type { JobResultDetail, JobResultRow } from "@/data/types";
import { AiStatus } from "@/features/ai/AiStatus";
import { MarkedPages } from "./MarkedPages";
import { t } from "@/i18n";

const tone: Record<string, "success" | "ember" | "gold" | undefined> = { correct: "success", incorrect: "ember", uncertain: "gold", missing: undefined };

/** Lokal AI natijasi: savolma-savol (test) yoki masalama-masala (nazorat ishi) */
function DetailDialog({ jobId, row, onClose }: { jobId: string; row: JobResultRow | null; onClose: () => void }) {
  return (
    <Dialog open={!!row} onOpenChange={(v) => !v && onClose()} title={row ? t.ai.detailTitle(row.student_name) : ""} description={row ? `${row.correct}/${row.total}` : undefined} size="xl">
      {row?.error && <p className="mb-3 text-sm text-ember-ink">{row.error}</p>}
      {row?.pages && <MarkedPages jobId={jobId} studentId={row.student_id} pages={row.pages} />}
      <ul className="space-y-2">
        {(row?.detail ?? []).map((d: JobResultDetail, i) => {
          const isTest = "question" in d;
          const num = isTest ? d.question : d.problem_number;
          const got = isTest ? d.answer : d.student_answer;
          const exp = isTest ? d.expected : d.expected_answer;
          return (
            <li key={`${num}-${i}`} className="rounded-[14px] border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="font-display">{isTest ? t.ai.question(num) : t.ai.problem(num)}</b>
                <Badge size="sm" tone={tone[d.status]}>{t.ai.status[d.status] ?? d.status}</Badge>
                <span className="ml-auto text-sm tnum">
                  {t.ai.studentWrote}: <b>{got || "—"}</b>
                  {exp && <span className="text-muted"> · {t.ai.expected}: {exp}</span>}
                </span>
              </div>
              {!isTest && d.student_steps.length > 0 && <p className="mt-2 whitespace-pre-line rounded-[10px] bg-surface-2 px-3 py-2 font-mono text-[13px]">{d.student_steps.join("\n")}</p>}
              {!isTest && d.feedback && <p className="mt-1.5 text-sm text-muted">{d.feedback}</p>}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

const c = t.checking;

export default function CheckingPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const plan = useUi((s) => s.teacherPlan);
  const { data: job, isLoading, isError, refetch } = useQuery({
    queryKey: ["job", id],
    queryFn: () => api.getJob(id),
    refetchInterval: (q) => (q.state.data?.stage === 3 ? false : 1000),
  });
  const ready = job?.stage === 3;
  const { data: rows } = useQuery({ queryKey: ["jobResults", id], queryFn: () => api.getJobResults(id), enabled: ready });
  const celebrated = useRef(false);
  const [detail, setDetail] = useState<JobResultRow | null>(null);
  const ai = isAiJob(id);

  useEffect(() => {
    if (ready && !celebrated.current && !job?.error) {
      celebrated.current = true;
      celebrate();
      toast.success(c.ready);
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    }
  }, [ready, qc, job?.error]);

  if (isLoading) return <SkeletonPage />;
  if (isError || !job) return <ErrorState onRetry={() => void refetch()} />;

  const uncertain = rows?.reduce((a, r) => a + r.uncertain, 0) ?? 0;

  return (
    <Page className="space-y-5">
      <PageHeader title={`${job.class_name} · ${job.title}`} subtitle={ready ? c.readyBody(job.total, uncertain) : c.body} />
      <Card className="p-5 md:p-7">
        <div className="flex flex-wrap items-center gap-5">
          <Uchqun mood={ready ? "victory" : "thinking"} size={88} />
          <div className="min-w-[220px] flex-1">
            <p className="font-display text-xl font-bold">{ready ? c.ready : c.title}</p>
            <div className="mt-3 flex items-center gap-3">
              <div className="flex-1"><ProgressBar value={job.done / job.total} tone="fire" height={10} label={`${job.done}/${job.total}`} /></div>
              <span className="font-display font-bold tnum">{job.done}/{job.total}</span>
            </div>
            {!ready && <p className="mt-2 text-sm text-muted">{t.teacher.jobs.eta(job.eta_minutes)}</p>}
          </div>
          {!ready && !ai &&
            (job.fast ? (
              <Badge tone="violet" icon={<Zap className="size-3" />}>{c.fastOn}</Badge>
            ) : (
              <Button
                variant="secondary"
                icon={<Zap className="size-4" />}
                onClick={async () => {
                  if (plan !== "pro") toast.demo(c.fastBody);
                  await api.fastCheck(id);
                  void refetch();
                }}
              >
                {c.fast} <Badge tone="violet" size="sm">Pro</Badge>
              </Button>
            ))}
        </div>
        <div className="mt-6"><JobStages stage={job.stage} /></div>
        {job.error && (
          <div className="mt-5 space-y-3">
            <p className="flex items-center gap-2 font-semibold text-ember-ink" role="alert"><AlertTriangle className="size-5" /> {t.ai.jobFailed}: {job.error}</p>
            <AiStatus />
          </div>
        )}
        {ai && !ready && <p className="mt-3 text-sm text-muted">{t.ai.perPhoto}</p>}
      </Card>

      {ready && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
              <p className="mr-auto font-display font-semibold">{c.ready}</p>
              <Button size="sm" variant="secondary" icon={<Download className="size-4" />} onClick={() => toast.success(c.exportDone)}>{c.exportXls}</Button>
            </div>
            {!rows ? (
              <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-surface-2/60 text-left text-xs font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3">{c.table.student}</th>
                    <th scope="col" className="px-4 py-3">{c.table.correct}</th>
                    <th scope="col" className="hidden px-4 py-3 sm:table-cell">{c.table.uncertain}</th>
                    <th scope="col" className="px-4 py-3">{c.table.score}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.student_id} className="border-t border-border">
                      <td className="px-4 py-2.5 font-medium"><Link to={`/teacher/students/${r.student_id}`} className="hover:underline">{r.student_name}</Link></td>
                      <td className="px-4 py-2.5 tnum">{r.correct}/{r.total}</td>
                      <td className="hidden px-4 py-2.5 sm:table-cell">{r.uncertain ? <Badge tone="gold" size="sm">{r.uncertain}</Badge> : "—"}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <ScorePill score={r.score} />
                          {r.detail && <Button size="sm" variant="ghost" onClick={() => setDetail(r)}>{t.ai.detail}</Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </motion.div>
      )}
      <DetailDialog jobId={id} row={detail} onClose={() => setDetail(null)} />
      <div className="flex justify-center"><Link to="/teacher"><Button variant="ghost">{c.backHome}</Button></Link></div>
    </Page>
  );
}
