import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Check, FileUp, ScanText, ScanSearch, Sparkles } from "lucide-react";
import { Badge, type Tone } from "@/design/ui/Badge";
import { ProgressBar } from "@/design/ui/Progress";
import { cn } from "@/design/ui/cn";
import { FlameIcon } from "@/design/Uchqun";
import type { BackgroundJob, StudentStatus } from "@/data/types";
import { t } from "@/i18n";

export const fmtScore = (n: number) => n.toFixed(1).replace(".", ",");
export const pct = (n: number) => `${Math.round(n * 100)}%`;

export function scoreTone(score: number | null | undefined): Tone {
  if (score == null) return "neutral";
  if (score >= 4.5) return "success";
  if (score >= 3.5) return "info";
  if (score >= 2.75) return "gold";
  return "ember";
}

export function ScorePill({ score, className }: { score: number | null | undefined; className?: string }) {
  return (
    <Badge tone={scoreTone(score)} className={cn("tnum", className)}>
      {score == null ? "—" : Number.isInteger(score) ? score : fmtScore(score)}
    </Badge>
  );
}

const statusTone: Record<StudentStatus, Tone> = { excellent: "success", steady: "info", declining: "gold", inactive: "ember" };
export function StatusChip({ status }: { status: StudentStatus }) {
  return <Badge tone={statusTone[status]}>{t.teacher.cls.status[status]}</Badge>;
}

export function PageHeader({ title, subtitle, action, back }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-6">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold leading-tight md:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

const stageIcons = [FileUp, ScanText, ScanSearch, Check];

/** “Fonda tekshirilmoqda”: pulsatsiyalanuvchi olov va bosqichlar */
export function JobStages({ stage }: { stage: number }) {
  return (
    <ol className="flex items-center gap-1" aria-label={t.teacher.jobs.stages[stage]}>
      {t.teacher.jobs.stages.map((s, i) => {
        const Icon = stageIcons[i];
        const done = i < stage || stage === 3;
        const active = i === stage && stage < 3;
        return (
          <li key={s} className="flex flex-1 items-center gap-1">
            <div className="flex flex-col items-center gap-1.5">
              <motion.span
                className={cn("grid size-9 place-items-center rounded-full border-2", done ? "border-success bg-success text-white" : active ? "border-primary bg-primary-soft text-primary-ink" : "border-border text-muted")}
                animate={active ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                transition={{ duration: 1.4, repeat: active ? Infinity : 0 }}
              >
                <Icon className="size-4" />
              </motion.span>
              <span className={cn("whitespace-nowrap text-[11px] font-semibold", active ? "text-primary-ink" : done ? "text-success-ink" : "text-muted")}>{s}</span>
            </div>
            {i < 3 && <span className={cn("mb-5 h-0.5 flex-1 rounded-full", i < stage ? "bg-success" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}

export function JobCard({ job, compact }: { job: BackgroundJob; compact?: boolean }) {
  const ready = job.stage === 3;
  return (
    <Link to={`/teacher/checking/${job.id}`} className="block rounded-[18px] border border-border bg-surface-2/60 p-4 transition-colors hover:border-border-strong">
      <div className="flex items-center gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", ready ? "bg-success-soft" : "bg-primary-soft")}>
          {ready ? <Check className="size-5 text-success" /> : <span className="pulse-fire"><FlameIcon size={26} /></span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{job.title}</p>
          <p className="text-sm text-muted tnum">
            {job.class_name} · {t.teacher.jobs.progress(job.done, job.total)} · {t.teacher.jobs.eta(job.eta_minutes)}
          </p>
        </div>
        {job.fast && <Badge tone="violet" icon={<Sparkles className="size-3" />}>Pro</Badge>}
      </div>
      <ProgressBar className="mt-3" value={job.done / job.total} tone={ready ? "success" : "fire"} label={job.title} />
      {!compact && <div className="mt-4"><JobStages stage={job.stage} /></div>}
    </Link>
  );
}

export function SectionTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function dayPart() {
  const h = new Date().getHours();
  const d = t.teacher.dayParts;
  return h < 5 ? d.night : h < 12 ? d.morning : h < 18 ? d.day : d.evening;
}

export function longDate(d = new Date()) {
  const months = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
  const days = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
  return `${d.getDate()}-${months[d.getMonth()]}, ${days[d.getDay()]}`;
}

export function shortDate(iso: string) {
  const d = new Date(iso);
  const months = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
  return `${d.getDate()}-${months[d.getMonth()]}`;
}

/** “21-dekabr, 20:00” */
export function dateTime(iso: string) {
  const d = new Date(iso);
  const months = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
  return `${d.getDate()}-${months[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function daysUntil(iso: string) {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
