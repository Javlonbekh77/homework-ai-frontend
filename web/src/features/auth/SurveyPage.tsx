import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Button } from "@/design/ui/Button";
import { ProgressBar, ProgressRing } from "@/design/ui/Progress";
import { Slider } from "@/design/ui/Slider";
import { Uchqun } from "@/design/Uchqun";
import { cn } from "@/design/ui/cn";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

type Answer = string | number | string[] | undefined;
type QKind = "single" | "multi" | "grades" | "grade" | "load" | "hours" | "goal";
interface Q {
  key: string;
  title: string;
  kind: QKind;
  options?: string[];
}

const ts = t.survey.teacher;
const ss = t.survey.student;

const teacherQs: Q[] = [
  { key: "subjects", title: ts.subjects.q, kind: "multi", options: ts.subjects.options },
  { key: "grades", title: ts.grades.q, kind: "grades" },
  { key: "classes", title: ts.load.q, kind: "load", options: ts.load.classes },
  { key: "hours", title: ts.hours.q, kind: "hours" },
  { key: "pain", title: ts.pain.q, kind: "single", options: ts.pain.options },
  { key: "track", title: ts.track.q, kind: "single", options: ts.track.options },
];

const studentQs: Q[] = [
  { key: "grade", title: ss.grade.q, kind: "grade" },
  { key: "time", title: ss.time.q, kind: "single", options: ss.time.options },
  { key: "check", title: ss.check.q, kind: "single", options: ss.check.options },
  { key: "enough", title: ss.enough.q, kind: "single", options: ss.enough.options },
  { key: "hardest", title: ss.hardest.q, kind: "single", options: ss.hardest.options },
  { key: "goal", title: ss.goal.q, kind: "goal" },
];

function OptionCard({ selected, onClick, children, multi }: { selected: boolean; onClick: () => void; children: ReactNode; multi?: boolean }) {
  return (
    <motion.button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      onClick={onClick}
      whileTap={{ scale: 0.97 }}
      animate={selected ? { scale: [1, 1.03, 1] } : { scale: 1 }}
      transition={{ duration: 0.22 }}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 rounded-[16px] border-2 px-4 py-3 text-left text-[15px] font-semibold transition-colors",
        selected ? "border-primary bg-primary-soft text-text" : "border-border bg-surface hover:border-border-strong hover:bg-surface-2",
      )}
    >
      <span
        className={cn(
          "grid size-6 shrink-0 place-items-center border-2 transition-colors",
          multi ? "rounded-[7px]" : "rounded-full",
          selected ? "border-primary bg-primary text-white" : "border-border-strong",
        )}
        aria-hidden
      >
        {selected && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      {children}
    </motion.button>
  );
}

export default function SurveyPage() {
  const { who = "teacher" } = useParams();
  const isStudent = who === "student";
  const qs = isStudent ? studentQs : teacherQs;
  const nav = useNavigate();
  const ui = useUi();
  const answers = isStudent ? ui.studentSurvey : ui.teacherSurvey;
  const setA = (key: string, v: Answer) => ui.setSurveyAnswer(isStudent ? "student" : "teacher", key, v);

  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [reaction, setReaction] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const q = qs[i];

  const go = (d: number) => {
    setReaction(null);
    if (i + d >= qs.length) {
      if (isStudent) setDone(true);
      else nav("/survey/teacher/result");
      return;
    }
    if (i + d < 0) {
      nav("/role");
      return;
    }
    setDir(d);
    setI(i + d);
  };

  const pickSingle = (v: string | number) => {
    setA(q.key, v);
    if (isStudent) setReaction(ss.reactions[i % ss.reactions.length]);
    if (q.kind === "goal") ui.setDailyGoal(Number(v));
    window.setTimeout(() => go(1), isStudent ? 650 : 280);
  };

  const toggleMulti = (v: string) => {
    const cur = (answers[q.key] as string[] | undefined) ?? [];
    setA(q.key, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
  };

  if (done) {
    return (
      <AuthShell>
        <motion.div className="flex min-h-[70dvh] flex-col items-center justify-center text-center" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
          <Uchqun mood="victory" size={140} />
          <h1 className="mt-4 font-display text-2xl font-bold">{t.survey.resultStudent.title}</h1>
          <div className="mt-6">
            <ProgressRing value={1} size={120} stroke={12} tone="fire" label={ss.goal.q}>
              <span className="font-display text-2xl font-bold tnum">{ui.dailyGoal}</span>
              <span className="-mt-3 block text-xs text-muted">{ss.goal.unit}</span>
            </ProgressRing>
          </div>
          <p className="mt-5 max-w-xs text-muted">{t.survey.resultStudent.body(ui.dailyGoal)}</p>
          <Button variant="fire" size="lg" className="mt-8 w-full max-w-xs" onClick={() => nav("/pricing?for=student")}>
            {t.survey.resultStudent.cta}
          </Button>
        </motion.div>
      </AuthShell>
    );
  }

  const canNext = q.kind === "multi" || q.kind === "grades" ? ((answers[q.key] as string[] | undefined)?.length ?? 0) > 0 : q.kind === "hours" || q.kind === "load" ? true : answers[q.key] !== undefined;

  return (
    <AuthShell>
      <div className="pt-2 md:pt-8">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label={t.common.back} onClick={() => go(-1)}>
            <ArrowLeft className="size-5" />
          </Button>
          <ProgressBar value={(i + 1) / qs.length} tone="fire" height={10} label={t.survey.progress(i + 1, qs.length)} />
          <button type="button" onClick={() => go(1)} className="h-11 shrink-0 rounded-[12px] px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text">
            {t.common.skip}
          </button>
        </div>

        <AnimatePresence mode="wait" custom={dir}>
          <motion.section
            key={q.key}
            custom={dir}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="mt-8"
            aria-labelledby={`q-${q.key}`}
          >
            {isStudent ? (
              <div className="mb-6 flex items-end gap-3">
                <Uchqun mood={reaction ? "victory" : "thinking"} size={76} />
                <div className="relative mb-4 flex-1 rounded-[18px] rounded-bl-[6px] border border-border bg-surface px-4 py-3 shadow-soft">
                  {i === 0 && !reaction && <p className="mb-1 text-sm text-muted">{ss.intro}</p>}
                  <h1 id={`q-${q.key}`} className="font-display text-lg font-semibold leading-snug">
                    {reaction ?? q.title}
                  </h1>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm font-semibold text-primary-ink tnum">{t.survey.progress(i + 1, qs.length)}</p>
                <h1 id={`q-${q.key}`} className="mt-1 font-display text-2xl font-bold leading-snug">
                  {q.title}
                </h1>
                {(q.kind === "multi" || q.kind === "grades") && <p className="mt-1 text-sm text-muted">{t.survey.multiHint}</p>}
                <div className="h-6" />
              </>
            )}

            {q.kind === "single" && (
              <div role="radiogroup" aria-labelledby={`q-${q.key}`} className="grid gap-3">
                {q.options!.map((o) => (
                  <OptionCard key={o} selected={answers[q.key] === o} onClick={() => pickSingle(o)}>
                    {o}
                  </OptionCard>
                ))}
              </div>
            )}

            {q.kind === "multi" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {q.options!.map((o) => (
                  <OptionCard multi key={o} selected={((answers[q.key] as string[]) ?? []).includes(o)} onClick={() => toggleMulti(o)}>
                    {o}
                  </OptionCard>
                ))}
              </div>
            )}

            {(q.kind === "grades" || q.kind === "grade") && (
              <div role={q.kind === "grade" ? "radiogroup" : "group"} aria-labelledby={`q-${q.key}`} className="grid grid-cols-4 gap-3 sm:grid-cols-6">
                {Array.from({ length: 11 }, (_, k) => String(k + 1)).map((g) => {
                  const sel = q.kind === "grade" ? answers[q.key] === g : ((answers[q.key] as string[]) ?? []).includes(g);
                  return (
                    <motion.button
                      key={g}
                      type="button"
                      role={q.kind === "grade" ? "radio" : "checkbox"}
                      aria-checked={sel}
                      aria-label={t.common.grade(Number(g))}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => (q.kind === "grade" ? pickSingle(g) : toggleMulti(g))}
                      className={cn(
                        "grid aspect-square place-items-center rounded-[16px] border-2 font-display text-xl font-bold transition-colors",
                        sel ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-surface hover:bg-surface-2",
                      )}
                    >
                      {g}
                    </motion.button>
                  );
                })}
              </div>
            )}

            {q.kind === "load" && (
              <div className="space-y-8">
                <div role="radiogroup" aria-labelledby={`q-${q.key}`} className="grid grid-cols-4 gap-3">
                  {q.options!.map((o) => (
                    <motion.button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={answers.classes === o}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setA("classes", o)}
                      className={cn("h-16 rounded-[16px] border-2 font-display text-lg font-bold", answers.classes === o ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-surface hover:bg-surface-2")}
                    >
                      {o}
                    </motion.button>
                  ))}
                </div>
                <div>
                  <div className="mb-3 flex items-baseline justify-between">
                    <p className="font-semibold">{ts.load.students}</p>
                    <p className="font-display text-lg font-bold text-primary-ink tnum">{ts.load.studentsValue(Number(answers.students ?? 90))}</p>
                  </div>
                  <Slider label={ts.load.students} min={20} max={300} step={10} value={Number(answers.students ?? 90)} onChange={(v) => setA("students", v)} />
                </div>
              </div>
            )}

            {q.kind === "hours" && (
              <div className="card p-6">
                <p className="text-center font-display text-5xl font-bold text-primary-ink tnum">{ts.hours.value(Number(answers.hours ?? 8))}</p>
                <div className="mt-8">
                  <Slider label={ts.hours.q} min={1} max={15} value={Number(answers.hours ?? 8)} onChange={(v) => setA("hours", v)} />
                  <div className="mt-2 flex justify-between text-sm text-muted">
                    <span>{ts.hours.min}</span>
                    <span>{ts.hours.max}</span>
                  </div>
                </div>
              </div>
            )}

            {q.kind === "goal" && (
              <div role="radiogroup" aria-labelledby={`q-${q.key}`} className="grid grid-cols-2 gap-3">
                {ss.goal.options.map((m, k) => (
                  <motion.button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={answers.goal === m}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => pickSingle(m)}
                    className={cn("rounded-[18px] border-2 p-4 text-left transition-colors", answers.goal === m ? "border-primary bg-primary-soft" : "border-border bg-surface hover:bg-surface-2")}
                  >
                    <span className="font-display text-3xl font-bold tnum">{m}</span> <span className="text-sm text-muted">{ss.goal.unit}</span>
                    <span className="mt-1 block text-sm font-semibold text-primary-ink">{ss.goal.labels[k]}</span>
                  </motion.button>
                ))}
              </div>
            )}
          </motion.section>
        </AnimatePresence>

        {(q.kind === "multi" || q.kind === "grades" || q.kind === "load" || q.kind === "hours") && (
          <Button className="mt-8" block size="lg" disabled={!canNext} onClick={() => go(1)}>
            {i === qs.length - 1 ? t.survey.finish : t.common.continue}
          </Button>
        )}
      </div>
    </AuthShell>
  );
}
