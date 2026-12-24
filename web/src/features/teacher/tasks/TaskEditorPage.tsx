import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { CheckCheck, ChevronLeft, FileText, Keyboard, NotebookPen, Plus, ScanLine, X, Sparkles } from "lucide-react";
import { api } from "@/data/api";
import { aiCheck } from "@/data/api/aiCheck";
import { previewUrl, uploads } from "@/data/api/uploads";
import { useClasses } from "@/data/hooks";
import type { AnswerProblem } from "@/data/types";
import { Page } from "@/design/motion";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge, Chip } from "@/design/ui/Badge";
import { Input } from "@/design/ui/Field";
import { Skeleton } from "@/design/ui/Skeleton";
import { toast } from "@/design/ui/Toast";
import { TextbookSvg } from "@/design/Notebook";
import { Uchqun } from "@/design/Uchqun";
import { celebrate } from "@/design/confetti";
import { cn } from "@/design/ui/cn";
import { AiStatus, aiErrorText } from "@/features/ai/AiStatus";
import { Dropzone } from "../assign/Dropzone";
import { PageHeader } from "../shared/bits";
import { KeyGrid, ProblemCard, StepNav, StepPills } from "./parts";
import { listPath, TaskActions } from "./TaskCard";
import { useTasks, type TaskFormat, type TaskKind, type TeacherTask } from "./taskStore";
import { t } from "@/i18n";

const k = t.tasks;
const SRC = "task:src";
const COUNTS = [5, 10, 15, 20, 25, 30];

type Draft = Pick<TeacherTask, "kind" | "format" | "class_id" | "title" | "which" | "problems" | "question_count" | "test_key">;

const FORMATS: Record<TaskKind, TaskFormat[]> = {
  homework: ["written", "test"],
  control: ["written", "test"],
  test: ["test", "template"],
};
const ICONS = { written: NotebookPen, test: FileText, template: ScanLine };

function TypeStep({ d, set, editing }: { d: Draft; set: (p: Partial<Draft>) => void; editing: boolean }) {
  const { data: classes } = useClasses();
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-sm font-semibold">{k.formatLabel}</p>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={k.formatLabel}>
          {FORMATS[d.kind].map((f) => {
            const Icon = ICONS[f];
            const on = d.format === f;
            return (
              <motion.button
                key={f}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={editing && !on}
                whileTap={{ scale: 0.98 }}
                onClick={() => set({ format: f })}
                className={cn("card flex items-start gap-3 p-5 text-left transition-colors disabled:opacity-50", on && "!border-primary ring-2 ring-primary/30")}
              >
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-[14px]", f === "written" ? "bg-primary-soft text-primary-ink" : "bg-info-soft text-info-ink")}><Icon className="size-6" /></span>
                <span>
                  <span className="block font-display text-lg font-semibold">{k.format[f]}</span>
                  <span className="text-sm text-muted">{k.formatBody[f]}</span>
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">{k.cls}</p>
        <div className="flex flex-wrap gap-2">
          {classes?.map((c) => (
            <Chip key={c.id} active={d.class_id === c.id} onClick={() => set({ class_id: c.id })}>
              {c.name} · {c.subject}
            </Chip>
          )) ?? <Skeleton className="h-11 w-60" />}
        </div>
      </div>
      <Input label={k.titleLabel} placeholder={k.titlePh} value={d.title} onChange={(e) => set({ title: e.target.value })} />
    </div>
  );
}

/** Manba oʻrniga: savollar bazasidan tuzish */
function GenerateCard({ d }: { d: Draft }) {
  const nav = useNavigate();
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={() => nav(`/teacher/paper/new?kind=${d.kind}&format=${d.format}&class=${d.class_id}`)}
      className="card flex w-full items-center gap-4 p-4 text-left hover:border-border-strong"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-primary-soft text-primary-ink"><Sparkles className="size-6" /></span>
      <span>
        <span className="block font-display text-lg font-semibold">{t.paper.short}</span>
        <span className="text-sm text-muted">{t.paper.shortBody}</span>
      </span>
    </motion.button>
  );
}

function SourceStep({ d, set, files, setFiles }: { d: Draft; set: (p: Partial<Draft>) => void; files: File[]; setFiles: (f: File[]) => void }) {
  const add = (fs: File[]) => {
    uploads.add(SRC, fs);
    setFiles(uploads.get(SRC));
  };
  return (
    <div className="space-y-5">
      <GenerateCard d={d} />
      <AiStatus />
      {d.format === "test" && (
        <div className="flex flex-wrap items-center gap-3">
          <Keyboard className="size-5 text-muted" />
          <span className="text-sm font-semibold">{k.questionCount}</span>
          <div className="flex flex-wrap gap-1.5">
            {COUNTS.map((n) => <Chip key={n} active={d.question_count === n} onClick={() => set({ question_count: n })}>{n}</Chip>)}
          </div>
        </div>
      )}
      <Dropzone title={d.format === "test" ? k.testSource : k.source} body={d.format === "test" ? k.testSourceBody : k.sourceBody} onFiles={add} />
      {files.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <AnimatePresence>
            {files.map((f, i) => (
              <motion.div key={`${f.name}-${i}`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="relative w-28 overflow-hidden rounded-[14px] border border-border bg-surface shadow-soft">
                <img src={previewUrl(f)} alt={f.name} className="aspect-[3/4] w-full object-cover" />
                <p className="truncate px-2 py-1 text-[11px] text-muted">{f.name}</p>
                <button
                  type="button"
                  aria-label={t.wizard.remove}
                  onClick={() => {
                    uploads.removeAt(SRC, i);
                    setFiles(uploads.get(SRC));
                  }}
                  className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-surface/90 text-muted shadow hover:text-ember-ink"
                >
                  <X className="size-4" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {d.format === "written" && <Input label={k.which} placeholder={k.whichPh} value={d.which ?? ""} onChange={(e) => set({ which: e.target.value })} />}
    </div>
  );
}

function AnalyzeStep({ d, files, onDone, onBack }: { d: Draft; files: File[]; onDone: (p: Partial<Draft>) => void; onBack: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    let alive = true;
    const tick = window.setInterval(() => setSecs((x) => x + 1), 1000);
    const run =
      d.format === "test"
        ? aiCheck.solveTestKey(files, d.question_count).then(({ key }) => {
            if (!alive) return;
            toast.success(k.keyFilled(Object.keys(key).length, d.question_count));
            onDone({ test_key: { ...d.test_key, ...key } });
          })
        : api.analyzeSource(files, undefined, d.which).then((p) => {
            if (!alive) return;
            onDone({ problems: p.map((x) => ({ ...x, approved: x.confidence >= 0.9 })) });
          });
    run.catch((e: unknown) => alive && setError(aiErrorText(e))).finally(() => clearInterval(tick));
    return () => {
      alive = false;
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (error)
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center" role="alert">
        <Uchqun mood="thinking" size={72} />
        <p className="font-display text-lg font-bold">{t.ai.analyzeFailed}</p>
        <p className="max-w-md text-sm text-muted">{error}</p>
        <AiStatus className="w-full max-w-md text-left" />
        <Button variant="secondary" onClick={onBack}>{t.ai.back}</Button>
      </div>
    );
  return (
    <div className="grid items-center gap-8 md:grid-cols-2" role="status" aria-live="polite">
      <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-[18px] border border-border shadow-soft-lg">
        {files[0] ? <img src={previewUrl(files[0])} alt="" className="aspect-[3/4] w-full object-cover" /> : <TextbookSvg className="h-auto w-full" />}
        <motion.div className="absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-primary/30 to-transparent" animate={{ top: ["-10%", "100%"] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }} />
      </div>
      <div>
        <div className="flex items-center gap-3">
          <Uchqun mood="thinking" size={64} />
          <div>
            <h2 className="font-display text-xl font-bold">{d.format === "test" ? k.solving : k.analyzing}</h2>
            <p className="text-sm text-muted tnum">{t.ai.reading(secs)}</p>
          </div>
        </div>
        {d.which && <p className="mt-4 rounded-[14px] bg-surface-2 px-4 py-3 text-sm">{k.which} <b>{d.which}</b></p>}
      </div>
    </div>
  );
}

function ConfirmStep({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  if (d.format === "test")
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted">{k.confirmTest}</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">{k.questionCount}</span>
          {COUNTS.map((n) => <Chip key={n} active={d.question_count === n} onClick={() => set({ question_count: n })}>{n}</Chip>)}
        </div>
        <KeyGrid count={d.question_count} value={d.test_key} onChange={(v) => set({ test_key: v })} />
      </div>
    );
  const approved = d.problems.filter((p) => p.approved).length;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{k.confirmWritten}</p>
        <div className="flex items-center gap-3">
          <Badge tone={approved === d.problems.length && approved ? "success" : "neutral"} className="tnum">{t.wizard.approvedCount(approved, d.problems.length)}</Badge>
          <Button size="sm" variant="soft" icon={<CheckCheck className="size-4" />} disabled={d.problems.some((p) => !p.correct_answer)} onClick={() => set({ problems: d.problems.map((p) => ({ ...p, approved: true })) })}>{t.wizard.approveAll}</Button>
        </div>
      </div>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {d.problems.map((p, i) => (
            <ProblemCard
              key={`${p.problem_number}-${i}`}
              p={p}
              onChange={(np) => set({ problems: d.problems.map((x, j) => (j === i ? np : x)) })}
              onRemove={() => {
                const before = d.problems;
                set({ problems: d.problems.filter((_, j) => j !== i) });
                toast.info(t.common.deleted, { onUndo: () => set({ problems: before }) });
              }}
            />
          ))}
        </AnimatePresence>
      </ul>
      <Button
        className="mt-3"
        variant="ghost"
        icon={<Plus className="size-4" />}
        onClick={() => {
          const last = Number(d.problems.at(-1)?.problem_number);
          const num = Number.isFinite(last) ? String(last + 1) : String(d.problems.length + 1);
          const blank: AnswerProblem = { problem_number: num, problem_text: `${num}-misol`, correct_answer: "", solution_steps: [], unreadable_parts: [], confidence: 1 };
          set({ problems: [...d.problems, blank] });
        }}
      >
        {k.addProblem}
      </Button>
    </div>
  );
}

function SavedStep({ id }: { id: string }) {
  const nav = useNavigate();
  const task = useTasks((s) => s.tasks.find((x) => x.id === id));
  if (!task) return null;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-8 text-center">
      <Uchqun mood="victory" size={120} />
      <h2 className="mt-3 font-display text-2xl font-bold">{k.savedTitle}</h2>
      <p className="mt-1 font-semibold">{task.title}</p>
      <p className="mt-2 max-w-lg text-muted">{k.savedBody}</p>
      <TaskActions task={task} className="mt-6 justify-center" />
      <Button className="mt-4" variant="ghost" onClick={() => nav(listPath(task))}>{k.toList}</Button>
    </motion.div>
  );
}

export default function TaskEditorPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const existing = useTasks((s) => (id ? s.tasks.find((x) => x.id === id) : undefined));
  const saveTask = useTasks((s) => s.save);
  const editing = !!existing;
  const kind = (existing?.kind ?? sp.get("kind") ?? "homework") as TaskKind;

  const [d, setD] = useState<Draft>(() =>
    existing
      ? { kind: existing.kind, format: existing.format, class_id: existing.class_id, title: existing.title, which: existing.which, problems: existing.problems, question_count: existing.question_count, test_key: existing.test_key }
      : {
          kind,
          format: (sp.get("format") as TaskFormat | null) ?? FORMATS[kind][0],
          class_id: sp.get("class") ?? "",
          title: "",
          which: "",
          problems: [],
          question_count: 10,
          test_key: {},
        },
  );
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const { data: myClasses } = useClasses();
  useEffect(() => {
    if (!d.class_id && myClasses?.length) set({ class_id: myClasses[0].id });
  });
  const [files, setFiles] = useState<File[]>(() => uploads.get(SRC));
  const [saved, setSaved] = useState<TeacherTask | null>(null);
  // tahrirlash: Turi → Tasdiqlash; yangi: Turi → Manba → AI tahlil → Tasdiqlash
  const steps = editing ? k.editSteps : k.steps;
  const [step, setStep] = useState(0);
  const confirmIdx = steps.length - 1;

  useEffect(() => () => uploads.clear(SRC), []);

  const keyMissing = useMemo(() => Array.from({ length: d.question_count }, (_, i) => String(i + 1)).filter((q) => !d.test_key[q]).length, [d.question_count, d.test_key]);
  const notApproved = d.problems.filter((p) => !p.approved || !p.correct_answer).length;

  if (id && !existing)
    return (
      <Page>
        <PageHeader title={k.editTitle} />
        <p className="text-muted">{t.common.notFoundBody}</p>
      </Page>
    );

  const title = editing ? k.editTitle : k.newTitle[d.kind];
  const back = (
    <Link to={editing ? listPath(existing) : listPath(d)} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
      <ChevronLeft className="size-4" /> {k.toList}
    </Link>
  );

  if (saved)
    return (
      <Page>
        <PageHeader back={back} title={title} />
        <Card className="p-5 md:p-7"><SavedStep id={saved.id} /></Card>
      </Page>
    );

  const save = () => {
    const task = saveTask({
      id: existing?.id,
      ...d,
      title: d.title.trim() || `${k.newTitle[d.kind]} · ${new Date().toLocaleDateString("uz-UZ")}`,
      test_key: Object.fromEntries(Object.entries(d.test_key).filter(([q]) => Number(q) <= d.question_count)),
    });
    if (editing) {
      toast.success(t.common.saved);
      nav(listPath(task));
      return;
    }
    celebrate();
    setSaved(task);
  };

  const next = () => {
    // shablonli test — blank konstruktori (skaner bilan tekshiriladi)
    if (step === 0 && d.format === "template") {
      nav(`/teacher/tests/new?class=${d.class_id}`);
      return;
    }
    if (step === confirmIdx) return save();
    if (editing) return setStep(confirmIdx);
    setStep(step + 1);
  };

  const skipAi = d.format === "test" && files.length === 0;
  let nextLabel: string | undefined;
  let disabled = false;
  let hint: string | undefined;
  if (step === 0 && d.format === "template") nextLabel = t.sheets.create;
  if (!editing && step === 1) {
    nextLabel = skipAi ? k.manualKey : k.analyze;
    disabled = d.format === "written" && files.length === 0;
  }
  if (step === confirmIdx) {
    nextLabel = editing ? k.saveEdit : k.save;
    if (d.format === "test") {
      disabled = keyMissing > 0;
      hint = keyMissing ? k.needKey(keyMissing) : undefined;
    } else {
      disabled = d.problems.length === 0 || notApproved > 0;
      hint = notApproved ? k.needApprove : undefined;
    }
  }

  return (
    <Page>
      <PageHeader back={back} title={title} />
      <StepPills steps={steps} current={step} />
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
          <Card className="p-5 md:p-7">
            {step === 0 && <TypeStep d={d} set={set} editing={editing} />}
            {!editing && step === 1 && <SourceStep d={d} set={set} files={files} setFiles={setFiles} />}
            {!editing && step === 2 && (
              <AnalyzeStep
                d={d}
                files={files}
                onBack={() => setStep(1)}
                onDone={(p) => {
                  set(p);
                  setStep(3);
                }}
              />
            )}
            {step === confirmIdx && <ConfirmStep d={d} set={set} />}
          </Card>
        </motion.div>
      </AnimatePresence>
      {!(step === 2 && !editing) && (
        <StepNav
          onBack={step === 0 ? () => nav(-1) : () => setStep(editing ? 0 : step === confirmIdx ? 1 : step - 1)}
          onNext={() => {
            if (!editing && step === 1 && skipAi) return setStep(confirmIdx);
            next();
          }}
          nextLabel={nextLabel}
          nextDisabled={disabled}
          fire={step === confirmIdx || (!editing && step === 1)}
          hint={hint}
        />
      )}
    </Page>
  );
}
