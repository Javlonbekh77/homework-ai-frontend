import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCheck, ClipboardCheck, FileText, MoreVertical, NotebookPen, Pencil, Printer, ScanLine, Send, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/data/api";
import { qk, useClasses } from "@/data/hooks";
import { Card } from "@/design/ui/Card";
import { Badge, Chip } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { Input } from "@/design/ui/Field";
import { Menu } from "@/design/ui/Menu";
import { toast } from "@/design/ui/Toast";
import { celebrate } from "@/design/confetti";
import { cn } from "@/design/ui/cn";
import { dateTime, shortDate } from "../shared/bits";
import { toProblems } from "../paper/generate";
import { plainAnswer, useTasks, type TeacherTask } from "./taskStore";
import { t } from "@/i18n";

const k = t.tasks;

const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T20:00`;
};

/** vazifa turiga qarab roʻyxat sahifasi */
export function listPath(task: Pick<TeacherTask, "kind" | "class_id">) {
  return task.kind === "homework" ? `/teacher/check/homework/${task.class_id}` : `/teacher/check/${task.kind}`;
}

/** "Oʻzingiz tekshiring": shablonli test — skaner, qolganlari — rasmlarni yuklash */
export function checkPath(task: TeacherTask) {
  return task.format === "template" && task.omr_test_id ? `/teacher/tests/${task.omr_test_id}/scan` : `/teacher/tasks/${task.id}/check`;
}

export function SendDialog({ task, open, onOpenChange }: { task: TeacherTask; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: classes } = useClasses();
  const cls = classes?.find((c) => c.id === task.class_id);
  const [deadline, setDeadline] = useState(tomorrow);
  const [busy, setBusy] = useState(false);
  const markSent = useTasks((s) => s.markSent);
  const qc = useQueryClient();
  const { data: paper } = useQuery({ queryKey: ["paper", task.paper_id], queryFn: () => api.getPaper(task.paper_id!), enabled: open && !!task.paper_id });
  const [v, setV] = useState(0);
  const send = async () => {
    setBusy(true);
    try {
      const res = await api.publishHomework({
        kind: task.kind,
        title: task.title,
        description: task.which ?? "",
        subject: cls?.subject ?? "Matematika",
        class_ids: [task.class_id],
        student_ids: [],
        deadline: new Date(deadline).toISOString(),
        problems: paper
          ? toProblems(paper.variants[v] ?? paper.variants[0])
          : task.format === "written"
            ? task.problems
            : Object.entries(task.test_key).map(([q, a]) => ({ problem_number: q, problem_text: t.ai.question(q), correct_answer: a, solution_steps: [], unreadable_parts: [], confidence: 1, approved: true })),
        variants: false,
      });
      markSent(task.id);
      void qc.invalidateQueries({ queryKey: ["class"] });
      celebrate();
      toast.success(k.sendDone(res.recipients));
      onOpenChange(false);
    } catch {
      toast.error(t.paper.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={k.sendTitle}
      description={cls ? k.sendBody(cls.name, cls.account_count ?? cls.student_count) : undefined}
      footer={<Button block variant="fire" icon={<Send className="size-4" />} loading={busy} disabled={!!task.paper_id && !paper} onClick={() => void send()}>{task.sent_at ? k.sendAgain : k.send}</Button>}
    >
      <div className="space-y-4 pb-2">
        {paper && paper.variants.length > 1 && (
          <div>
            <p className="mb-2 text-sm font-semibold">{t.paper.whichVariant}</p>
            <div className="flex flex-wrap gap-2">{paper.variants.map((_, i) => <Chip key={i} active={v === i} onClick={() => setV(i)}>{t.paper.variant(i + 1)}</Chip>)}</div>
          </div>
        )}
        <Input type="datetime-local" label={k.deadline} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** Ikki tanlov — doim birga turadi: biri bosilsa ham ikkinchisi qoladi */
export function TaskActions({ task, size = "md", className }: { task: TeacherTask; size?: "sm" | "md"; className?: string }) {
  const nav = useNavigate();
  const [send, setSend] = useState(false);
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <Button size={size} variant={task.sent_at ? "secondary" : "soft"} icon={task.sent_at ? <CheckCheck className="size-4" /> : <Send className="size-4" />} onClick={() => setSend(true)}>
        {task.sent_at ? k.sendAgain : k.send}
      </Button>
      <Button size={size} variant="fire" icon={task.format === "template" ? <ScanLine className="size-4" /> : <ClipboardCheck className="size-4" />} onClick={() => nav(checkPath(task))}>
        {task.format === "template" ? k.scan : k.checkSelf}
      </Button>
      {task.paper_id && <Button size={size} variant="secondary" icon={<Printer className="size-4" />} onClick={() => nav(`/teacher/paper/${task.id}`)}>{t.paper.print}</Button>}
      <SendDialog task={task} open={send} onOpenChange={setSend} />
    </div>
  );
}

export function TaskCard({ task }: { task: TeacherTask }) {
  const nav = useNavigate();
  const remove = useTasks((s) => s.remove);
  const restore = useTasks((s) => s.restore);
  const [confirm, setConfirm] = useState(false);
  const qc = useQueryClient();
  const { data: classes } = useClasses();
  const cls = classes?.find((c) => c.id === task.class_id);
  const Icon = task.format === "written" ? NotebookPen : task.format === "template" ? ScanLine : FileText;
  const keyLine =
    task.format === "written" ? k.problems(task.problems.length) : k.questions(task.question_count);
  const lastJob = task.job_ids[0];
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-[12px]", task.format === "written" ? "bg-primary-soft text-primary-ink" : "bg-info-soft text-info-ink")}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-semibold">{task.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <Badge size="sm">{k.format[task.format]}</Badge>
            {cls && task.kind !== "homework" && <Badge size="sm">{cls.name}</Badge>}
            <span>{keyLine}</span>
            <span>· {shortDate(task.updated_at)}</span>
            {task.sent_at && <Badge size="sm" tone="success" icon={<CheckCheck className="size-3" />}>{k.sentAt(dateTime(task.sent_at))}</Badge>}
            {lastJob && (
              <Link to={`/teacher/checking/${lastJob}`} className="font-semibold text-primary-ink hover:underline">
                {k.results} ({k.checks(task.job_ids.length)})
              </Link>
            )}
          </div>
          {task.format === "written" && task.problems.length > 0 && (
            <p className="mt-2 truncate text-sm text-muted">
              {task.problems.slice(0, 6).map((p) => `${p.problem_number}) ${plainAnswer(p.correct_answer)}`).join(" · ")}
            </p>
          )}
        </div>
        <Menu
          label={k.edit}
          trigger={<Button size="icon" variant="ghost" aria-label={k.edit}><MoreVertical className="size-5" /></Button>}
          items={[
            { key: "e", label: k.edit, icon: <Pencil className="size-4" />, onSelect: () => nav(task.paper_id ? `/teacher/paper/${task.id}` : task.format === "template" && task.omr_test_id ? `/teacher/tests/${task.omr_test_id}` : `/teacher/tasks/${task.id}/edit`) },
            { key: "d", label: k.remove, icon: <Trash2 className="size-4" />, danger: true, onSelect: () => setConfirm(true) },
          ]}
        />
      </div>
      <TaskActions task={task} size="sm" className="mt-3" />
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        size="sm"
        title={k.removeConfirm(task.title)}
        description={k.removeBody}
        footer={
          <div className="flex w-full gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setConfirm(false)}>{t.common.cancel}</Button>
            <Button
              variant="danger"
              className="flex-1"
              icon={<Trash2 className="size-4" />}
              onClick={async () => {
                setConfirm(false);
                // shablonli test: blank ham oʻchadi (qaytarilsa — qayta saqlanadi)
                const omr = task.omr_test_id ? await api.getOmrTest(task.omr_test_id).catch(() => null) : null;
                if (omr) await api.deleteOmrTest(omr.id);
                const paper = task.paper_id ? await api.getPaper(task.paper_id).catch(() => null) : null;
                if (paper) await api.deletePaper(paper.id);
                const old = remove(task.id);
                void qc.invalidateQueries({ queryKey: qk.omrTests });
                toast.info(k.removed, {
                  onUndo: async () => {
                    if (omr) await api.saveOmrTest(omr);
                    if (paper) await api.savePaper(paper);
                    if (old) restore(old);
                    void qc.invalidateQueries({ queryKey: qk.omrTests });
                  },
                });
              }}
            >
              {k.remove}
            </Button>
          </div>
        }
      >
        <p className="pb-2 text-[15px] text-muted">{k.removeBody}</p>
      </Dialog>
    </Card>
  );
}
