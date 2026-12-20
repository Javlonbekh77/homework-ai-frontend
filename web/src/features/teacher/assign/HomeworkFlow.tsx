import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, BookOpen, Check, CheckCheck, ChevronDown, Pencil, Printer, Shuffle, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { api } from "@/data/api";
import { useClasses, useQuestions, useTopicName, useTopics } from "@/data/hooks";
import { useQuery } from "@tanstack/react-query";
import type { AnswerProblem } from "@/data/types";
import { Button } from "@/design/ui/Button";
import { Badge, Chip } from "@/design/ui/Badge";
import { Card } from "@/design/ui/Card";
import { Input, Select, Textarea } from "@/design/ui/Field";
import { Dialog } from "@/design/ui/Dialog";
import { Avatar } from "@/design/ui/Avatar";
import { Skeleton } from "@/design/ui/Skeleton";
import { Segmented } from "@/design/ui/Tabs";
import { MathText } from "@/design/Math";
import { TextbookSvg } from "@/design/Notebook";
import { Uchqun } from "@/design/Uchqun";
import { celebrate } from "@/design/confetti";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { Dropzone } from "./Dropzone";
import { BlankDialog } from "./BlankDialog";
import { useWizard } from "./wizardStore";
import { dateTime } from "../shared/bits";
import { t } from "@/i18n";

const w = t.wizard;

export function StepNav({ onBack, onNext, nextLabel, nextDisabled, loading, fire }: { onBack?: () => void; onNext?: () => void; nextLabel?: string; nextDisabled?: boolean; loading?: boolean; fire?: boolean }) {
  return (
    <div className="sticky bottom-20 z-20 mt-6 flex gap-3 rounded-[20px] border border-border bg-surface/90 p-3 shadow-soft-lg backdrop-blur-xl lg:bottom-4">
      {onBack && <Button variant="ghost" onClick={onBack}>{t.common.back}</Button>}
      {onNext && (
        <Button className="ml-auto min-w-40" variant={fire ? "fire" : "primary"} onClick={onNext} disabled={nextDisabled} loading={loading}>
          {nextLabel ?? t.common.next}
        </Button>
      )}
    </div>
  );
}

function TopicStep() {
  const s = useWizard();
  const { data: classes } = useClasses();
  const { data: topics } = useTopics();
  const topicName = useTopicName();
  return (
    <div className="space-y-6">
      <Select label={w.subject} value={s.subject} onChange={(e) => s.set({ subject: e.target.value as typeof s.subject })} options={["Matematika", "Fizika", "Ona tili"].map((x) => ({ value: x, label: x }))} />
      <div>
        <p className="mb-2 text-sm font-semibold">{w.cls}</p>
        <div className="flex flex-wrap gap-2">
          {classes?.map((c) => (
            <Chip key={c.id} active={s.classIds.includes(c.id)} onClick={() => s.set({ classIds: s.classIds.includes(c.id) ? s.classIds.filter((x) => x !== c.id) : [...s.classIds, c.id] })}>
              {c.name}
            </Chip>
          )) ?? <Skeleton className="h-11 w-60" />}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">{w.topic}</p>
        <div className="flex flex-wrap gap-2">
          {topics?.map((tp) => (
            <Chip key={tp.id} active={s.topicId === tp.id} onClick={() => s.set({ topicId: tp.id, title: w.titleAuto(tp.name) })}>
              {tp.name}
            </Chip>
          ))}
        </div>
      </div>
      <Input label={w.titleLabel} value={s.title || (s.topicId ? w.titleAuto(topicName(s.topicId)) : "")} onChange={(e) => s.set({ title: e.target.value })} />
    </div>
  );
}

function SourceStep({ onBank }: { onBank: () => void }) {
  const s = useWizard();
  return (
    <div className="space-y-5">
      <Dropzone title={w.uploadTitle} body={w.uploadBody} onFiles={(names) => s.set({ pages: s.pages + names.length, pageNames: [...s.pageNames, ...names] })}>
        <Button variant="ghost" icon={<Sparkles className="size-4" />} onClick={() => s.set({ pages: s.pages + 1, pageNames: [...s.pageNames, "Algebra-8, 56-bet.jpg"] })}>
          {w.sample}
        </Button>
      </Dropzone>
      {s.pages > 0 && (
        <div>
          <p className="mb-3 text-sm font-semibold text-success-ink">{w.pagesAdded(s.pages)}</p>
          <div className="flex flex-wrap gap-3">
            <AnimatePresence>
              {s.pageNames.map((n, i) => (
                <motion.div key={`${n}-${i}`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="group relative w-28 overflow-hidden rounded-[14px] border border-border bg-surface shadow-soft">
                  <TextbookSvg seed={i + 3} className="h-auto w-full" />
                  <p className="truncate px-2 py-1 text-[11px] text-muted">{n}</p>
                  <button type="button" aria-label={w.remove} onClick={() => s.set({ pages: s.pages - 1, pageNames: s.pageNames.filter((_, k) => k !== i) })} className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-surface/90 text-muted shadow hover:text-ember-ink">
                    <X className="size-4" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
      <button type="button" onClick={onBank} className="card flex w-full items-center gap-3 p-4 text-left hover:border-border-strong">
        <span className="grid size-11 place-items-center rounded-[12px] bg-info-soft text-info-ink"><BookOpen className="size-5" /></span>
        <span className="flex-1 font-semibold">{w.orBank}</span>
        <ChevronDown className="size-5 -rotate-90 text-muted" />
      </button>
    </div>
  );
}

function AnalyzeStep({ onDone }: { onDone: () => void }) {
  const s = useWizard();
  const [phase, setPhase] = useState(0);
  const [found, setFound] = useState<AnswerProblem[] | null>(null);
  useEffect(() => {
    let alive = true;
    const timers = [window.setTimeout(() => setPhase(1), 800), window.setTimeout(() => setPhase(2), 1700)];
    void api.analyzeSource(s.pages, s.topicId ?? undefined).then((p) => {
      if (!alive) return;
      setFound(p);
      s.set({ problems: p.map((x) => ({ ...x, approved: false })) });
      window.setTimeout(() => alive && onDone(), 1100);
    });
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="grid items-center gap-8 md:grid-cols-2" role="status" aria-live="polite">
      <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-[18px] border border-border shadow-soft-lg">
        <TextbookSvg className="h-auto w-full" />
        <motion.div className="absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-primary/30 to-transparent" animate={{ top: ["-10%", "100%"] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }} />
        {found &&
          found.map((_, i) => (
            <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.12 }} className="absolute left-[5%] grid size-6 place-items-center rounded-full bg-success text-white" style={{ top: `${(82 + i * 40) / 3.8}%` }}>
              <Check className="size-3.5" />
            </motion.span>
          ))}
      </div>
      <div>
        <div className="flex items-center gap-3">
          <Uchqun mood={found ? "victory" : "thinking"} size={64} />
          <h2 className="font-display text-xl font-bold">{found ? w.found(found.length) : `${w.analyzing}…`}</h2>
        </div>
        <ol className="mt-6 space-y-3">
          {w.analyzeSteps.map((st, i) => {
            const done = found || phase > i;
            const active = !found && phase === i;
            return (
              <li key={st} className="flex items-center gap-3">
                <span className={cn("grid size-8 place-items-center rounded-full border-2", done ? "border-success bg-success text-white" : active ? "border-primary" : "border-border")}>
                  {done ? <Check className="size-4" /> : active ? <span className="size-2.5 animate-ping rounded-full bg-primary" /> : null}
                </span>
                <span className={cn("font-medium", !done && !active && "text-muted")}>{st}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function KeyStep() {
  const s = useWizard();
  const opts = [
    { id: "ai" as const, icon: Wand2, ...w.keyAi },
    { id: "variants" as const, icon: Shuffle, ...w.keyVariants },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2" role="radiogroup" aria-label={w.keyTitle}>
      {opts.map((o) => (
        <motion.button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={s.keyMode === o.id}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => s.set({ keyMode: o.id })}
          className={cn("card flex flex-col items-start gap-3 p-6 text-left transition-colors", s.keyMode === o.id && "!border-primary ring-2 ring-primary/30")}
        >
          <span className="grid size-12 place-items-center rounded-[14px] bg-primary-soft text-primary-ink"><o.icon className="size-6" /></span>
          <span className="font-display text-lg font-semibold">{o.title}</span>
          <span className="text-sm text-muted">{o.body}</span>
        </motion.button>
      ))}
    </div>
  );
}

function ProblemCard({ p, onChange, onRemove }: { p: AnswerProblem; onChange: (p: AnswerProblem) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(p.correct_answer.replace(/\$/g, ""));
  const low = p.confidence < 0.8;
  return (
    <motion.li layout exit={{ opacity: 0, x: 60 }} className={cn("rounded-[18px] border bg-surface p-4 transition-colors", p.approved ? "border-success/50 bg-success-soft/30" : low ? "border-gold/60" : "border-border")}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 font-display text-sm font-bold">{p.problem_number}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px]"><MathText text={p.problem_text} /></p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">{w.answer}:</span>
            {editing ? (
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  onChange({ ...p, correct_answer: `$${val}$` });
                  setEditing(false);
                }}
              >
                <input autoFocus aria-label={w.editAnswer} value={val} onChange={(e) => setVal(e.target.value)} className="h-9 w-40 rounded-[10px] border border-primary bg-surface px-2.5 font-mono text-sm outline-none" />
                <Button type="submit" size="sm" variant="soft">{t.common.save}</Button>
              </form>
            ) : (
              <b className="rounded-[8px] bg-surface-2 px-2 py-0.5"><MathText text={p.correct_answer} /></b>
            )}
            {low && !p.approved && <Badge tone="gold" icon={<AlertTriangle className="size-3" />}>{w.lowConfidence}</Badge>}
          </div>
          <button type="button" onClick={() => setOpen(!open)} className="mt-2 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary-ink">
            {w.steps} <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
          <AnimatePresence>
            {open && (
              <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="list-decimal space-y-1 overflow-hidden pl-5 text-sm text-muted">
                {p.solution_steps.map((st) => <li key={st}><MathText text={st} /></li>)}
              </motion.ol>
            )}
          </AnimatePresence>
        </div>
        <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
          <Button size="icon" variant="ghost" aria-label={w.editAnswer} onClick={() => setEditing(!editing)}><Pencil className="size-4" /></Button>
          <Button size="icon" variant="ghost" aria-label={w.remove} onClick={onRemove}><Trash2 className="size-4" /></Button>
          <Button size="sm" variant={p.approved ? "success" : "secondary"} icon={<Check className="size-4" />} onClick={() => onChange({ ...p, approved: !p.approved })} aria-pressed={!!p.approved} aria-label={p.approved ? w.approved : w.approve}>
            <span className="hidden sm:inline">{p.approved ? w.approved : w.approve}</span>
          </Button>
        </div>
      </div>
    </motion.li>
  );
}

function ResultStep() {
  const s = useWizard();
  const approved = s.problems.filter((p) => p.approved).length;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{w.resultHint}</p>
        <div className="flex items-center gap-3">
          <Badge tone={approved === s.problems.length ? "success" : "neutral"} className="tnum">{w.approvedCount(approved, s.problems.length)}</Badge>
          <Button size="sm" variant="soft" icon={<CheckCheck className="size-4" />} onClick={() => s.set({ problems: s.problems.map((p) => ({ ...p, approved: true })) })}>{w.approveAll}</Button>
        </div>
      </div>
      {s.keyMode === "variants" && (
        <div className="mb-4 flex items-center gap-3 rounded-[16px] bg-violet-soft p-3 text-sm">
          <Shuffle className="size-5 text-violet" />
          {w.keyVariants.body}
        </div>
      )}
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {s.problems.map((p, i) => (
            <ProblemCard
              key={p.problem_number}
              p={p}
              onChange={(np) => s.set({ problems: s.problems.map((x, k) => (k === i ? np : x)) })}
              onRemove={() => {
                const before = s.problems;
                s.set({ problems: s.problems.filter((_, k) => k !== i) });
                toast.info(t.common.deleted, { onUndo: () => useWizard.getState().set({ problems: before }) });
              }}
            />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function TargetStep() {
  const s = useWizard();
  const { data: classes } = useClasses();
  const [blank, setBlank] = useState(false);
  const firstClass = s.classIds[0] ?? "c-8b";
  const { data: students } = useQuery({ queryKey: ["classStudents", firstClass], queryFn: () => api.getClassStudents(firstClass), enabled: s.target === "students" });
  return (
    <div className="space-y-6">
      <Segmented label={w.toWhom} value={s.target} onChange={(v) => s.set({ target: v })} options={[{ value: "class", label: w.wholeClass }, { value: "students", label: w.pickStudents }]} />
      {s.target === "class" ? (
        <div className="flex flex-wrap gap-2">
          {classes?.map((c) => (
            <Chip key={c.id} active={s.classIds.includes(c.id)} onClick={() => s.set({ classIds: s.classIds.includes(c.id) ? s.classIds.filter((x) => x !== c.id) : [...s.classIds, c.id] })}>
              {c.name} · {c.student_count}
            </Chip>
          ))}
        </div>
      ) : (
        <div className="card max-h-80 overflow-y-auto p-2">
          {!students ? (
            <div className="space-y-2 p-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : (
            students.map((st) => {
              const on = s.studentIds.includes(st.id);
              return (
                <label key={st.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-2 hover:bg-surface-2">
                  <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={on} onChange={() => s.set({ studentIds: on ? s.studentIds.filter((x) => x !== st.id) : [...s.studentIds, st.id] })} />
                  <Avatar name={st.full_name} color={st.avatar_color} size={32} />
                  <span className="font-medium">{st.full_name}</span>
                </label>
              );
            })
          )}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Input type="datetime-local" label={w.deadline} value={s.deadline} onChange={(e) => s.set({ deadline: e.target.value })} />
        <Textarea label={w.note} placeholder={w.notePlaceholder} value={s.note} onChange={(e) => s.set({ note: e.target.value })} className="md:row-span-2" />
      </div>
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <span className="grid size-11 place-items-center rounded-[12px] bg-surface-2"><Printer className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{w.blank}</p>
          <p className="text-sm text-muted">{w.blankBody}</p>
        </div>
        <Button variant="secondary" onClick={() => setBlank(true)}>{t.common.open}</Button>
      </Card>
      <BlankDialog open={blank} onOpenChange={setBlank} numbers={s.problems.map((p) => p.problem_number)} title={s.title || w.title} />
    </div>
  );
}

function SentStep({ result }: { result: { cls: string; n: number } }) {
  const nav = useNavigate();
  const reset = useWizard((s) => s.reset);
  return (
    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-10 text-center">
      <motion.div initial={{ y: 40, rotate: -15 }} animate={{ y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 160, damping: 12 }}>
        <Uchqun mood="victory" size={140} />
      </motion.div>
      <h2 className="mt-4 font-display text-2xl font-bold">{w.sentTitle}</h2>
      <p className="mt-2 text-lg text-muted">{w.sentBody(result.cls, result.n)}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button variant="secondary" onClick={() => { reset(); }}>{w.another}</Button>
        <Button onClick={() => { reset(); nav("/teacher"); }}>{w.toDashboard}</Button>
      </div>
    </motion.div>
  );
}

function BankPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; onPick: (p: AnswerProblem[]) => void }) {
  const s = useWizard();
  const { data, isLoading } = useQuestions({ topic_id: s.topicId ?? undefined, status: "approved" });
  const [sel, setSel] = useState<string[]>([]);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={w.orBank}
      footer={
        <Button
          disabled={!sel.length}
          onClick={() => {
            const qs = data?.filter((q) => sel.includes(q.id)) ?? [];
            onPick(qs.map((q, i) => ({ problem_number: String(i + 1), problem_text: q.text, correct_answer: q.answer, solution_steps: [`Javob: ${q.answer}`], unreadable_parts: [], confidence: 0.99, approved: true })));
            setSel([]);
          }}
        >
          {t.bank.selected(sel.length)} · {t.common.continue}
        </Button>
      }
    >
      <ul className="space-y-2 pb-2">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)
          : data?.map((q) => {
              const on = sel.includes(q.id);
              return (
                <li key={q.id}>
                  <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] border p-3", on ? "border-primary bg-primary-soft/40" : "border-border hover:bg-surface-2")}>
                    <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== q.id) : [...sel, q.id])} />
                    <span className="flex-1 text-sm"><MathText text={q.text} /></span>
                  </label>
                </li>
              );
            })}
      </ul>
    </Dialog>
  );
}

export function HomeworkFlow({ onExit }: { onExit: () => void }) {
  const s = useWizard();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ cls: string; n: number } | null>(null);
  const [bank, setBank] = useState(false);
  const { data: classes } = useClasses();
  const topicName = useTopicName();
  const step = s.step;
  const go = (n: number) => s.set({ step: n });

  if (result) return <SentStep result={result} />;

  const send = async () => {
    setSending(true);
    const res = await api.publishHomework({
      kind: "homework",
      title: s.title || (s.topicId ? w.titleAuto(topicName(s.topicId)) : w.title),
      description: s.note,
      subject: s.subject,
      topic_id: s.topicId ?? undefined,
      class_ids: s.classIds,
      student_ids: s.target === "students" ? s.studentIds : [],
      deadline: new Date(s.deadline).toISOString(),
      problems: s.problems,
      variants: s.keyMode === "variants",
    });
    setSending(false);
    celebrate();
    setResult({ cls: res.class_names.join(", ") || classes?.[0]?.name || "", n: res.recipients });
  };

  return (
    <div>
      <ol className="scrollbar-none -mx-1 mb-6 flex gap-1.5 overflow-x-auto px-1" aria-label={w.title}>
        {w.hwSteps.map((st, i) => (
          <li key={st} className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={i > step || step === 2}
              onClick={() => i < step && go(i)}
              aria-current={i === step ? "step" : undefined}
              className={cn("flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors", i === step ? "bg-text text-bg" : i < step ? "bg-success-soft text-success-ink hover:brightness-95" : "bg-surface-2 text-muted")}
            >
              <span className="grid size-5 place-items-center rounded-full bg-surface/30 text-xs">{i < step ? <Check className="size-3" /> : i + 1}</span>
              {st}
            </button>
            {i < w.hwSteps.length - 1 && <span className="h-px w-3 bg-border" />}
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
          <Card className="p-5 md:p-7">
            {step === 0 && <TopicStep />}
            {step === 1 && <SourceStep onBank={() => setBank(true)} />}
            {step === 2 && <AnalyzeStep onDone={() => go(3)} />}
            {step === 3 && (
              <>
                <h2 className="mb-5 font-display text-lg font-semibold">{w.keyTitle}</h2>
                <KeyStep />
              </>
            )}
            {step === 4 && (
              <>
                <h2 className="mb-1 font-display text-lg font-semibold">{w.resultTitle}</h2>
                <ResultStep />
              </>
            )}
            {step === 5 && (
              <>
                <h2 className="mb-5 font-display text-lg font-semibold">{w.toWhom}</h2>
                <TargetStep />
              </>
            )}
            {step === 6 && (
              <div className="flex flex-col items-center py-6 text-center">
                <Uchqun mood="happy" size={96} />
                <h2 className="mt-3 font-display text-xl font-bold">{s.title || (s.topicId ? w.titleAuto(topicName(s.topicId)) : w.title)}</h2>
                <p className="mt-1 text-muted">
                  {s.problems.length} ta misol · {s.target === "class" ? s.classIds.map((id) => classes?.find((c) => c.id === id)?.name).join(", ") : t.bank.selected(s.studentIds.length)} · {dateTime(s.deadline)}
                </p>
              </div>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>

      {step !== 2 && (
        <StepNav
          onBack={() => (step === 0 ? onExit() : go(step === 3 ? 1 : step - 1))}
          onNext={step === 6 ? send : () => go(step + 1)}
          nextLabel={step === 6 ? w.send : undefined}
          fire={step === 6}
          loading={sending}
          nextDisabled={
            (step === 0 && (!s.classIds.length || !s.topicId)) ||
            (step === 1 && s.pages === 0) ||
            (step === 3 && !s.keyMode) ||
            (step === 4 && (s.problems.length === 0 || s.problems.some((p) => !p.approved))) ||
            (step === 5 && (s.target === "class" ? !s.classIds.length : !s.studentIds.length))
          }
        />
      )}
      <BankPicker
        open={bank}
        onOpenChange={setBank}
        onPick={(p) => {
          setBank(false);
          s.set({ problems: p, keyMode: "ai", step: 4, pages: 0 });
        }}
      />
    </div>
  );
}
