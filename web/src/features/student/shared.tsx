import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { BookOpenCheck, ClipboardCheck, Clock3, FileCheck2 } from "lucide-react";
import type { HomeworkKind, StudentTask } from "@/data/types";
import { Badge } from "@/design/ui/Badge";
import { cn } from "@/design/ui/cn";
import { ScorePill } from "@/features/teacher/shared/bits";
import { t } from "@/i18n";

const s = t.student;

export const kindIcon: Record<HomeworkKind, typeof BookOpenCheck> = {
  homework: BookOpenCheck,
  test: ClipboardCheck,
  control: FileCheck2,
  dictation: FileCheck2,
};

/** Muddatgacha qolgan vaqt, har daqiqada yangilanadi */
export function useCountdown(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!iso) return { text: "", urgent: false, over: false };
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return { text: s.overdue, urgent: true, over: true };
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return { text: h >= 48 ? s.leftD(Math.floor(h / 24)) : h >= 24 ? s.leftDH(Math.floor(h / 24), h % 24) : s.leftH(h, m), urgent: h < 24, over: false };
}

export function Countdown({ iso, className }: { iso: string | null; className?: string }) {
  const c = useCountdown(iso);
  if (!c.text) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold", c.over ? "text-ember-ink" : c.urgent ? "text-gold-ink" : "text-muted", className)}>
      <Clock3 className="size-4" />
      {c.text}
    </span>
  );
}

export function TaskRow({ task, to }: { task: StudentTask; to?: string }) {
  const hw = task.homework;
  const Icon = kindIcon[hw.kind];
  const href = to ?? (task.state === "graded" && task.submission ? `/student/results/${task.submission.id}` : `/student/tasks/${hw.id}`);
  return (
    <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}>
      <Link to={href} className="card flex min-h-[76px] items-center gap-4 p-4 hover:border-border-strong">
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-[14px]", task.state === "overdue" ? "bg-ember-soft text-ember-ink" : task.state === "graded" ? "bg-success-soft text-success-ink" : "bg-primary-soft text-primary-ink")}>
          <Icon className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{hw.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {task.state === "graded" ? (
              <span className="text-sm text-muted">{task.submission && s.result.correct(task.submission.correct_count, task.submission.total_problems)}</span>
            ) : task.state === "checking" ? (
              <Badge tone="info" size="sm">{s.tasks.checkingNote}</Badge>
            ) : (
              <Countdown iso={hw.deadline} />
            )}
          </div>
        </div>
        {task.state === "graded" && task.submission && <ScorePill score={task.submission.score} className="!size-11 justify-center !p-0 font-display !text-lg" />}
      </Link>
    </motion.div>
  );
}
