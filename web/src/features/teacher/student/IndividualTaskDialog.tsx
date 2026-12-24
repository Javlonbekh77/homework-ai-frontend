import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, RefreshCw, Send, Trash2, CheckCircle2 } from "lucide-react";
import { api } from "@/data/api";
import type { Difficulty, IndividualTaskDraft, Question, Student, TopicId } from "@/data/types";
import { Dialog } from "@/design/ui/Dialog";
import { Button } from "@/design/ui/Button";
import { Segmented } from "@/design/ui/Tabs";
import { Badge } from "@/design/ui/Badge";
import { Skeleton } from "@/design/ui/Skeleton";
import { Chip } from "@/design/ui/Badge";
import { MathText } from "@/design/Math";
import { Uchqun } from "@/design/Uchqun";
import { celebrate } from "@/design/confetti";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { useTopicName } from "@/data/hooks";
import { t } from "@/i18n";

const k = t.teacher.task;

/** Mahsulotning asosiy “wow” funksiyasi: zaif mavzu boʻyicha individual vazifa */
export function IndividualTaskDialog({ student, topic, open, onOpenChange }: { student: Student; topic: TopicId | null; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [draft, setDraft] = useState<IndividualTaskDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [count, setCount] = useState(5);
  const [diff, setDiff] = useState<Difficulty>(2);
  const [deadline, setDeadline] = useState(1);
  const [sending, setSending] = useState(false);
  const first = student.full_name.split(" ")[0];
  const topicName = useTopicName();

  const load = async (c = count, d = diff) => {
    if (!topic) return;
    setLoading(true);
    const res = await api.draftIndividualTask(student.id, topic, d, c);
    setDraft(res);
    setLoading(false);
  };

  useEffect(() => {
    if (open && topic) {
      setStep(0);
      setCount(5);
      setDiff(2);
      setDraft(null);
      void load(5, 2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, topic]);

  const replace = async (q: Question) => {
    if (!draft || !topic) return;
    setReplacing(q.id);
    const nq = await api.replaceQuestion(topic, diff, draft.questions.map((x) => x.id));
    setDraft({ ...draft, questions: draft.questions.map((x) => (x.id === q.id ? nq : x)) });
    setReplacing(null);
  };

  const remove = (q: Question) => {
    if (!draft) return;
    const before = draft;
    setDraft({ ...draft, questions: draft.questions.filter((x) => x.id !== q.id) });
    setCount((c) => c - 1);
    toast.info(t.common.deleted, { onUndo: () => { setDraft(before); setCount(before.questions.length); } });
  };

  const changeCount = (d: number) => {
    const c = Math.min(10, Math.max(1, count + d));
    setCount(c);
    if (!draft || !topic) return;
    if (c < draft.questions.length) setDraft({ ...draft, questions: draft.questions.slice(0, c) });
    else if (c > draft.questions.length)
      void api.replaceQuestion(topic, diff, draft.questions.map((x) => x.id)).then((nq) => setDraft((cur) => (cur ? { ...cur, questions: [...cur.questions, nq] } : cur)));
  };

  const send = async () => {
    if (!draft) return;
    setSending(true);
    try {
      await api.sendIndividualTask(draft, String(deadline));
    } catch (e) {
      return void toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
    setStep(2);
    celebrate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={step === 2 ? k.sent(first) : k.title(first)}
      description={step === 2 ? k.sentBody : topic ? k.subtitle(topicName(topic)) : undefined}
      footer={
        step === 0 ? (
          <>
            <Button variant="ghost" icon={<RefreshCw className="size-4" />} onClick={() => void load()} disabled={loading}>{k.regenerate}</Button>
            <Button onClick={() => setStep(1)} disabled={loading || !draft?.questions.length}>{t.common.next}</Button>
          </>
        ) : step === 1 ? (
          <>
            <Button variant="ghost" onClick={() => setStep(0)}>{t.common.back}</Button>
            <Button variant="fire" loading={sending} icon={<Send className="size-4" />} onClick={send}>{k.send}</Button>
          </>
        ) : (
          <Button onClick={() => onOpenChange(false)}>{t.common.done}</Button>
        )
      }
    >
      {step < 2 && (
        <ol className="mb-5 flex gap-2" aria-label="Bosqichlar">
          {k.steps.map((s, i) => (
            <li key={s} className={cn("flex flex-1 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold", i === step ? "bg-primary-soft text-primary-ink" : i < step ? "bg-success-soft text-success-ink" : "bg-surface-2 text-muted")}>
              <span className="grid size-5 place-items-center rounded-full bg-surface text-xs">{i < step ? "✓" : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      )}

      <AnimatePresence mode="wait">
        {step === 0 && (
          <motion.div key="s0" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-muted">{k.count}</span>
                <div className="flex items-center rounded-[14px] bg-surface-2 p-1">
                  <Button size="icon" variant="ghost" aria-label="−" onClick={() => changeCount(-1)} disabled={count <= 1}><Minus className="size-4" /></Button>
                  <span className="w-8 text-center font-display text-lg font-bold tnum" aria-live="polite">{count}</span>
                  <Button size="icon" variant="ghost" aria-label="+" onClick={() => changeCount(1)} disabled={count >= 10}><Plus className="size-4" /></Button>
                </div>
              </div>
              <Segmented
                label={k.difficulty}
                value={String(diff)}
                onChange={(v) => {
                  const d = Number(v) as Difficulty;
                  setDiff(d);
                  void load(count, d);
                }}
                options={k.levels.map((l, i) => ({ value: String(i + 1), label: l }))}
              />
            </div>

            {loading ? (
              <div className="space-y-3" role="status" aria-label={k.picking}>
                <div className="flex items-center gap-3 rounded-[16px] bg-primary-soft/50 p-3">
                  <Uchqun mood="thinking" size={48} />
                  <p className="text-sm font-medium">{k.picking}</p>
                </div>
                {Array.from({ length: count }).map((_, i) => <Skeleton key={i} className="h-16" />)}
              </div>
            ) : (
              <motion.ol className="space-y-2.5" initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.06 } } }}>
                <AnimatePresence initial={false}>
                  {draft?.questions.map((q, i) => (
                    <motion.li
                      key={q.id}
                      layout
                      variants={{ h: { opacity: 0, y: 10 }, s: { opacity: 1, y: 0 } }}
                      exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
                      className="flex items-start gap-3 rounded-[16px] border border-border bg-surface p-3.5"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-primary-soft font-display text-sm font-bold text-primary-ink">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <AnimatePresence mode="wait">
                          {replacing === q.id ? (
                            <motion.div key="r" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Skeleton className="h-5 w-3/4" /></motion.div>
                          ) : (
                            <motion.div key={q.id} initial={{ opacity: 0, rotateX: -50 }} animate={{ opacity: 1, rotateX: 0 }}>
                              <p className="text-[15px]"><MathText text={q.text} /></p>
                              <p className="mt-1 text-sm text-muted">{k.answer}: <MathText text={q.answer} /></p>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                      <Badge tone={q.difficulty === 1 ? "success" : q.difficulty === 2 ? "gold" : "ember"} size="sm">{k.levels[q.difficulty - 1]}</Badge>
                      <div className="flex shrink-0">
                        <Button size="icon" variant="ghost" aria-label={k.replace} onClick={() => void replace(q)} disabled={!!replacing}><RefreshCw className={cn("size-4", replacing === q.id && "animate-spin")} /></Button>
                        <Button size="icon" variant="ghost" aria-label={k.remove} onClick={() => remove(q)}><Trash2 className="size-4" /></Button>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </motion.ol>
            )}
          </motion.div>
        )}

        {step === 1 && (
          <motion.div key="s1" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="space-y-5 pb-2">
            <div>
              <p className="mb-2 text-sm font-semibold">{k.deadline}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={k.deadline}>
                {k.deadlines.map((dl, i) => (
                  <Chip key={dl} active={deadline === i + 1} onClick={() => setDeadline(i + 1)}>{dl}</Chip>
                ))}
              </div>
            </div>
            <div className="rounded-[18px] bg-surface-2 p-4">
              <div className="flex items-center gap-3">
                <Uchqun mood="happy" size={52} animate={false} />
                <div>
                  <p className="font-semibold">{student.full_name}</p>
                  <p className="text-sm text-muted">{topic && topicName(topic)} · {draft?.questions.length} ta misol · {k.levels[diff - 1].toLowerCase()} · {k.deadlines[deadline - 1].toLowerCase()}</p>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div key="s2" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-6 text-center">
            <motion.div initial={{ x: -60, y: 40, rotate: -20, opacity: 0 }} animate={{ x: 0, y: 0, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 140, damping: 14 }}>
              <Uchqun mood="victory" size={120} />
            </motion.div>
            <p className="mt-4 flex items-center gap-2 font-semibold text-success-ink"><CheckCircle2 className="size-5" /> {k.sent(first)}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </Dialog>
  );
}
