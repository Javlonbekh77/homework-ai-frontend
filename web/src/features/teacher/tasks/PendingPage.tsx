import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Hourglass, Loader2, X } from "lucide-react";
import { api } from "@/data/api";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { cn } from "@/design/ui/cn";
import { FlameIcon } from "@/design/Uchqun";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { ProgressBar } from "@/design/ui/Progress";
import { EmptyState } from "@/design/EmptyState";
import { toast } from "@/design/ui/Toast";
import { AiStatus, aiErrorText } from "@/features/ai/AiStatus";
import { dateTime, JobStages, PageHeader } from "../shared/bits";
import { useTasks, type PendingCheck } from "./taskStore";
import { omrReport } from "@/data/api/omrReport";
import { useClassGroups } from "@/features/telegram/classGroups";
import { toReport } from "@/features/telegram/report";
import { t } from "@/i18n";

const k = t.tasks;

/** Sinf Telegram guruhga ulangan va «avtomatik» yoqilgan bo'lsa — xulosani yuboradi */
async function autoSend(p: PendingCheck, kind: "test" | "control") {
  const classId = p.class_id ?? useTasks.getState().tasks.find((x) => x.id === p.task_id)?.class_id;
  const g = useClassGroups.getState();
  const link = classId ? g.links[classId] : undefined;
  if (!link?.auto || g.sent[p.job_id]) return;
  try {
    const rows = await api.getJobResults(p.job_id);
    await omrReport.send(toReport(link.group.id, `${p.class_name} · ${p.title}`, kind, rows));
    g.markSent(p.job_id);
    toast.success("Xulosa Telegram guruhga yuborildi", { body: link.group.title });
  } catch {
    toast.error("Telegramga yuborilmadi", { body: "Natijalar sahifasidan qayta yuboring" });
  }
}

/** Orqadagi tekshiruvlarni kuzatadi (har qaysi sahifada): tugasa — ogohlantirish */
export function PendingWatcher() {
  const all = useTasks((s) => s.pending);
  const pending = all.filter((p) => !p.notified);
  const update = useTasks((s) => s.updatePending);
  const nav = useNavigate();
  const qc = useQueryClient();
  const results = useQueries({
    queries: pending.map((p) => ({
      queryKey: ["job", p.job_id],
      queryFn: () => api.getJob(p.job_id),
      refetchInterval: 3000,
      retry: 1,
    })),
  });
  useEffect(() => {
    results.forEach((r, i) => {
      const p = pending[i];
      const job = r.data;
      if (!p) return;
      if (r.isError && r.failureCount > 1) {
        update(p.job_id, { notified: true, failed: true, finished: true });
        return;
      }
      if (job?.stage !== 3) return;
      update(p.job_id, { notified: true, finished: true, failed: !!job.error });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      if (!job.error) void autoSend(p, job.kind);
      if (job.error) toast.error(`${p.title}: ${k.failed}`, { body: job.error });
      else toast.success(k.doneToast(p.title), { body: k.doneBody(p.class_name, job.total), action: { label: k.open, run: () => nav(`/teacher/checking/${p.job_id}`) } });
    });
  });
  return null;
}

function Row({ p }: { p: PendingCheck }) {
  const hide = useTasks((s) => s.hidePending);
  const { data: job, isError, error } = useQuery({
    queryKey: ["job", p.job_id],
    queryFn: () => api.getJob(p.job_id),
    refetchInterval: (q) => (q.state.data?.stage === 3 ? false : 3000),
    retry: 1,
  });
  const ready = job?.stage === 3 && !job.error;
  const failed = isError || !!job?.error;
  const status = failed ? (
    <Badge tone="ember" icon={<AlertTriangle className="size-3" />}>{k.failed}</Badge>
  ) : ready ? (
    <Badge tone="success" icon={<CheckCircle2 className="size-3" />}>{k.ready}</Badge>
  ) : job && job.stage > 0 ? (
    <Badge tone="primary" icon={<Loader2 className="size-3 animate-spin" />}>{k.checking}</Badge>
  ) : (
    <Badge tone="gold" icon={<Hourglass className="size-3" />}>{k.waiting}</Badge>
  );
  return (
    <Link
      to={`/teacher/checking/${p.job_id}`}
      className="card block p-4 transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-soft-lg"
    >
      <div className="flex items-start gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", failed ? "bg-ember-soft" : ready ? "bg-success-soft" : "bg-primary-soft")}>
          {failed ? <AlertTriangle className="size-5 text-ember-ink" /> : ready ? <Check className="size-5 text-success" /> : <span className="pulse-fire"><FlameIcon size={26} /></span>}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-display text-lg font-semibold">{p.title}</p>
            {status}
          </div>
          <p className="text-sm text-muted">{p.class_name} · {dateTime(p.started_at)}</p>
          {job && !failed && !ready && (
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-ink tnum">
              <Loader2 className="size-3 animate-spin" /> {k.photosChecking(p.photos ?? job.total)}
            </p>
          )}
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label={k.hide}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            hide(p.job_id);
          }}
        >
          <X className="size-4" />
        </Button>
      </div>
      {job && !failed && (
        <div className="mt-3 flex items-center gap-3">
          <div className="flex-1"><ProgressBar value={job.total ? job.done / job.total : 0} tone={ready ? "success" : "fire"} height={8} label={`${job.done}/${job.total}`} /></div>
          <span className="text-sm font-semibold tnum">{job.done}/{job.total}</span>
        </div>
      )}
      {job && !failed && !ready && <div className="mt-4"><JobStages stage={job.stage} /></div>}
      {failed && <p className="mt-2 text-sm text-ember-ink">{job?.error ?? aiErrorText(error)}</p>}
      <span className="mt-3 inline-flex min-h-11 items-center gap-1 font-semibold text-primary-ink">
        {ready ? k.open : k.watch} <ChevronRight className="size-4" />
      </span>
    </Link>
  );
}

export default function PendingPage() {
  const pending = useTasks((s) => s.pending);
  const nav = useNavigate();
  const running = pending.filter((p) => !p.finished);
  const done = pending.filter((p) => p.finished);
  return (
    <Page>
      <PageHeader title={k.pendingTitle} subtitle={k.pendingBody} />
      {running.length > 0 && <AiStatus className="mb-4" />}
      {pending.length === 0 ? (
        <EmptyState title={k.pendingEmpty} action={k.hubTitle} onAction={() => nav("/teacher/check")} />
      ) : (
        <div className="space-y-6">
          {running.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold">{k.waiting} · {running.length}</h2>
              <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
                {running.map((p) => <StaggerItem as="li" key={p.job_id}><Row p={p} /></StaggerItem>)}
              </Stagger>
            </section>
          )}
          {done.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold">{k.ready} · {done.length}</h2>
              <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
                {done.map((p) => <StaggerItem as="li" key={p.job_id}><Row p={p} /></StaggerItem>)}
              </Stagger>
            </section>
          )}
        </div>
      )}
    </Page>
  );
}
