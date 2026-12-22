import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { BookOpenCheck, ChevronLeft, ClipboardCheck, FileCheck2 } from "lucide-react";
import { useClasses } from "@/data/hooks";
import { Page } from "@/design/motion";
import { Skeleton } from "@/design/ui/Skeleton";
import { cn } from "@/design/ui/cn";
import { AiDot } from "@/features/ai/AiStatus";
import { PageHeader } from "../shared/bits";
import { TaskList } from "./TaskList";
import { useTasks, type TaskKind } from "./taskStore";
import { t } from "@/i18n";

const k = t.tasks;
const KINDS: { id: TaskKind; icon: typeof BookOpenCheck; tone: string }[] = [
  { id: "homework", icon: BookOpenCheck, tone: "bg-primary-soft text-primary-ink" },
  { id: "test", icon: ClipboardCheck, tone: "bg-info-soft text-info-ink" },
  { id: "control", icon: FileCheck2, tone: "bg-violet-soft text-violet" },
];

function Back({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
      <ChevronLeft className="size-4" /> {label}
    </Link>
  );
}

/** /teacher/check — Uy vazifasi · Test · Nazorat ishi */
export default function CheckHubPage() {
  const nav = useNavigate();
  const tasks = useTasks((s) => s.tasks);
  return (
    <Page>
      <PageHeader title={<span className="inline-flex items-center gap-3">{k.hubTitle} <AiDot /></span>} subtitle={k.hubBody} />
      <div className="grid gap-4 md:grid-cols-3">
        {KINDS.map((tp, i) => {
          const n = tasks.filter((x) => x.kind === tp.id).length;
          return (
            <motion.button
              key={tp.id}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => nav(`/teacher/check/${tp.id}`)}
              className="card relative flex min-h-44 flex-col items-start gap-3 p-6 text-left hover:border-border-strong hover:shadow-soft-lg"
            >
              <span className={cn("grid size-14 place-items-center rounded-[16px]", tp.tone)}><tp.icon className="size-7" /></span>
              <span className="font-display text-xl font-semibold">{k.kinds[tp.id].title}</span>
              <span className="text-sm text-muted">{k.kinds[tp.id].body}</span>
              {n > 0 && <span className="absolute right-4 top-4 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold tnum">{n}</span>}
            </motion.button>
          );
        })}
      </div>
    </Page>
  );
}

/** /teacher/check/homework — avval sinf tanlanadi */
export function HomeworkClassesPage() {
  const nav = useNavigate();
  const { data: classes } = useClasses();
  const tasks = useTasks((s) => s.tasks);
  return (
    <Page>
      <PageHeader back={<Back to="/teacher/check" label={k.hubTitle} />} title={k.kinds.homework.title} subtitle={k.pickClass} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="list">
        {classes
          ? classes.map((c) => {
              const n = tasks.filter((x) => x.kind === "homework" && x.class_id === c.id).length;
              return (
                <motion.button key={c.id} role="listitem" type="button" whileTap={{ scale: 0.97 }} onClick={() => nav(`/teacher/check/homework/${c.id}`)} className="card p-5 text-left hover:border-border-strong">
                  <p className="font-display text-2xl font-bold">{c.name}</p>
                  <p className="mt-1 text-sm text-muted">{c.subject} · {t.common.students(c.student_count)}</p>
                  {n > 0 && <p className="mt-2 text-sm font-semibold text-primary-ink">{k.list}: {n}</p>}
                </motion.button>
              );
            })
          : Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
    </Page>
  );
}

/** /teacher/check/homework/:classId · /teacher/check/test · /teacher/check/control */
export function TaskListPage({ kind }: { kind: TaskKind }) {
  const { classId } = useParams();
  const { data: classes } = useClasses();
  const cls = classes?.find((c) => c.id === classId);
  const back = kind === "homework" ? <Back to="/teacher/check/homework" label={k.pickClass} /> : <Back to="/teacher/check" label={k.hubTitle} />;
  return (
    <Page>
      <PageHeader back={back} title={cls ? `${cls.name} · ${k.kinds[kind].title}` : k.kinds[kind].title} subtitle={kind === "homework" ? undefined : k.kinds[kind].body} />
      <TaskList kind={kind} classId={kind === "homework" ? classId : undefined} />
    </Page>
  );
}

export function HomeworkListPage() {
  return <TaskListPage kind="homework" />;
}
export function TestListPage() {
  return <TaskListPage kind="test" />;
}
export function ControlListPage() {
  return <TaskListPage kind="control" />;
}
