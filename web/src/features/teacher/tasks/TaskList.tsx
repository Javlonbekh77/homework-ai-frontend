import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { FileText, Plus, ScanLine, Sparkles } from "lucide-react";
import { useOmrTests } from "@/data/hooks";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { EmptyState } from "@/design/EmptyState";
import { Stagger, StaggerItem } from "@/design/motion";
import { cn } from "@/design/ui/cn";
import { SectionTitle } from "../shared/bits";
import { TaskCard } from "./TaskCard";
import { useTasks, type TaskKind } from "./taskStore";
import { t } from "@/i18n";

const k = t.tasks;

/** Test yaratish: avval turini tanlash — shablon (skaner) yoki yozma (kalit bilan) */
export function NewTestDialog({ open, onOpenChange, classId }: { open: boolean; onOpenChange: (v: boolean) => void; classId?: string }) {
  const nav = useNavigate();
  const q = classId ? `class=${classId}` : "";
  const opts = [
    { id: "paper" as const, icon: Sparkles, go: () => nav(`/teacher/paper/new?kind=test${q ? `&${q}` : ""}`) },
    { id: "template" as const, icon: ScanLine, go: () => nav(`/teacher/tests/new${q ? `?${q}` : ""}`) },
    { id: "test" as const, icon: FileText, go: () => nav(`/teacher/tasks/new?kind=test&format=test${q ? `&${q}` : ""}`) },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={k.pickFormat} size="md">
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        {opts.map((o) => (
          <motion.button key={o.id} type="button" whileTap={{ scale: 0.98 }} onClick={o.go} className={cn("card flex flex-col items-start gap-3 p-5 text-left hover:border-border-strong", o.id === "paper" && "sm:col-span-2")}>
            <span className="grid size-12 place-items-center rounded-[14px] bg-info-soft text-info-ink"><o.icon className="size-6" /></span>
            <span className="font-display text-lg font-semibold">{o.id === "paper" ? t.paper.short : o.id === "template" ? k.format.template : `${k.format.written} test`}</span>
            <span className="text-sm text-muted">{o.id === "paper" ? t.paper.shortBody : k.formatBody[o.id]}</span>
          </motion.button>
        ))}
      </div>
    </Dialog>
  );
}

/** Shablonli (blank) testlar ham roʻyxatda vazifa sifatida turadi: yuborish, skanerlash, tahrirlash, oʻchirish */
function useSyncOmrTests(enabled: boolean) {
  const { data } = useOmrTests();
  useEffect(() => {
    if (!enabled || !data) return;
    const st = useTasks.getState();
    for (const o of data) {
      const ex = st.tasks.find((x) => x.omr_test_id === o.id);
      if (ex && ex.title === o.title && ex.question_count === o.questions && ex.class_id === o.class_id) continue;
      st.save({ id: ex?.id, kind: "test", format: "template", class_id: o.class_id, title: o.title, problems: [], question_count: o.questions, test_key: {}, omr_test_id: o.id, sent_at: ex?.sent_at });
    }
  }, [enabled, data]);
}

export function TaskList({ kind, classId, title }: { kind: TaskKind; classId?: string; title?: string }) {
  const nav = useNavigate();
  const all = useTasks((s) => s.tasks);
  const [testDlg, setTestDlg] = useState(false);
  useSyncOmrTests(kind === "test");
  const tasks = all.filter((x) => x.kind === kind && (!classId || x.class_id === classId));

  const add = () => {
    if (kind === "test") return setTestDlg(true);
    nav(`/teacher/tasks/new?kind=${kind}${classId ? `&class=${classId}` : ""}`);
  };
  const addLabel = kind === "test" ? k.addTest : kind === "control" ? k.addControl : k.add;
  const empty = kind === "test" ? k.emptyTests : kind === "control" ? k.emptyControl : k.empty;

  return (
    <div>
      <SectionTitle
        title={title ?? k.list}
        action={
          <Button variant="fire" icon={<Plus className="size-4" />} onClick={add} aria-label={addLabel}>
            <span className="hidden sm:inline">{addLabel}</span>
          </Button>
        }
      />
      {tasks.length === 0 ? (
        <EmptyState title={empty} action={addLabel} onAction={add} />
      ) : (
        <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
          {tasks.map((task) => (
            <StaggerItem as="li" key={task.id}>
              <TaskCard task={task} />
            </StaggerItem>
          ))}
        </Stagger>
      )}
      <NewTestDialog open={testDlg} onOpenChange={setTestDlg} classId={classId} />
    </div>
  );
}
