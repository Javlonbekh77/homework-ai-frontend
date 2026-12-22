import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, ChevronDown, Pencil, Trash2 } from "lucide-react";
import type { AnswerProblem } from "@/data/types";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { MathText } from "@/design/Math";
import { cn } from "@/design/ui/cn";
import { OPTIONS } from "./taskStore";
import { t } from "@/i18n";

const w = t.wizard;

export function StepNav({ onBack, onNext, nextLabel, nextDisabled, loading, fire, hint }: { onBack?: () => void; onNext?: () => void; nextLabel?: string; nextDisabled?: boolean; loading?: boolean; fire?: boolean; hint?: string }) {
  return (
    <div className="sticky bottom-20 z-20 mt-6 flex items-center gap-3 rounded-[20px] border border-border bg-surface/90 p-3 shadow-soft-lg backdrop-blur-xl lg:bottom-4">
      {onBack && <Button variant="ghost" onClick={onBack}>{t.common.back}</Button>}
      {hint && <p className="ml-auto hidden text-sm text-muted sm:block">{hint}</p>}
      {onNext && (
        <Button className={cn("min-w-40", !hint && "ml-auto")} variant={fire ? "fire" : "primary"} onClick={onNext} disabled={nextDisabled} loading={loading}>
          {nextLabel ?? t.common.next}
        </Button>
      )}
    </div>
  );
}

export function StepPills({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="scrollbar-none -mx-1 mb-6 flex gap-1.5 overflow-x-auto px-1">
      {steps.map((st, i) => (
        <li key={st} className="flex shrink-0 items-center gap-1.5">
          <span
            aria-current={i === current ? "step" : undefined}
            className={cn("flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold", i === current ? "bg-text text-bg" : i < current ? "bg-success-soft text-success-ink" : "bg-surface-2 text-muted")}
          >
            <span className="grid size-5 place-items-center rounded-full bg-surface/30 text-xs">{i < current ? <Check className="size-3" /> : i + 1}</span>
            {st}
          </span>
          {i < steps.length - 1 && <span className="h-px w-3 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

/** AI topgan misol: matn, javob (tahrirlanadi), yechim qadamlari, tasdiqlash */
export function ProblemCard({ p, onChange, onRemove }: { p: AnswerProblem; onChange: (p: AnswerProblem) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(!p.correct_answer);
  const [val, setVal] = useState(p.correct_answer.replace(/\$/g, ""));
  const [text, setText] = useState(p.problem_text);
  const low = p.confidence < 0.8;
  return (
    <motion.li layout exit={{ opacity: 0, x: 60 }} className={cn("rounded-[18px] border bg-surface p-4 transition-colors", p.approved ? "border-success/50 bg-success-soft/30" : low ? "border-gold/60" : "border-border")}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 font-display text-sm font-bold">{p.problem_number}</span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                onChange({ ...p, problem_text: text.trim() || p.problem_text, correct_answer: val.trim(), approved: true });
                setEditing(false);
              }}
            >
              <textarea aria-label={t.tasks.titleLabel} value={text} onChange={(e) => setText(e.target.value)} rows={2} className="w-full rounded-[10px] border border-border bg-surface px-2.5 py-2 text-[15px] outline-none focus:border-primary" />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm text-muted">{w.answer}:</span>
                <input autoFocus aria-label={w.editAnswer} value={val} onChange={(e) => setVal(e.target.value)} className="h-9 w-44 rounded-[10px] border border-primary bg-surface px-2.5 font-mono text-sm outline-none" />
                <Button type="submit" size="sm" variant="soft" disabled={!val.trim()}>{t.common.save}</Button>
              </div>
            </form>
          ) : (
            <>
              <p className="text-[15px]"><MathText text={p.problem_text} /></p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">{w.answer}:</span>
                <b className="rounded-[8px] bg-surface-2 px-2 py-0.5"><MathText text={p.correct_answer} /></b>
                {low && !p.approved && <Badge tone="gold" icon={<AlertTriangle className="size-3" />}>{w.lowConfidence}</Badge>}
              </div>
            </>
          )}
          {p.solution_steps.length > 0 && !editing && (
            <>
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
            </>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
          <Button size="icon" variant="ghost" aria-label={w.editAnswer} onClick={() => setEditing(!editing)}><Pencil className="size-4" /></Button>
          <Button size="icon" variant="ghost" aria-label={w.remove} onClick={onRemove}><Trash2 className="size-4" /></Button>
          <Button size="sm" variant={p.approved ? "success" : "secondary"} icon={<Check className="size-4" />} disabled={!p.correct_answer} onClick={() => onChange({ ...p, approved: !p.approved })} aria-pressed={!!p.approved} aria-label={p.approved ? w.approved : w.approve}>
            <span className="hidden sm:inline">{p.approved ? w.approved : w.approve}</span>
          </Button>
        </div>
      </div>
    </motion.li>
  );
}

/** Test kaliti: har savolga A/B/C/D */
export function KeyGrid({ count, value, onChange }: { count: number; value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => {
        const q = String(i + 1);
        return (
          <li key={q} className={cn("flex items-center gap-2 rounded-[14px] px-3 py-1.5", value[q] ? "bg-surface-2" : "bg-gold-soft/50")}>
            <span className="w-7 font-display text-sm font-bold tnum">{q}.</span>
            <div className="flex gap-1" role="radiogroup" aria-label={t.ai.question(q)}>
              {OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={value[q] === o}
                  onClick={() => onChange({ ...value, [q]: o })}
                  className={cn("grid size-10 place-items-center rounded-full text-sm font-bold transition-colors", value[q] === o ? "bg-primary-fill text-on-primary" : "bg-surface hover:bg-surface-3")}
                >
                  {o}
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
