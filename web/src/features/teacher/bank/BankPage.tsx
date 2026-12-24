import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, CheckCircle2, ChevronRight, Plus, Printer, RefreshCw, Search, Shuffle, Sparkles, X } from "lucide-react";
import { api } from "@/data/api";
import { qk, useQuestions, useTopics } from "@/data/hooks";
import type { Difficulty, Question, QuestionStatus, QuestionVariant, TopicId } from "@/data/types";
import type { QuestionFilters } from "@/data/api/Api";
import { Card } from "@/design/ui/Card";
import { Badge, Chip } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Input, Select } from "@/design/ui/Field";
import { Dialog } from "@/design/ui/Dialog";
import { Skeleton } from "@/design/ui/Skeleton";
import { Segmented } from "@/design/ui/Tabs";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { useTasks } from "../tasks/taskStore";
import { PageHeader } from "../shared/bits";
import { t } from "@/i18n";

const b = t.bank;
const levels = t.teacher.task.levels;
const diffTone = (d: Difficulty) => (d === 1 ? "success" : d === 2 ? "gold" : "ember");

function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = window.setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

function VariantDialog({ q, onOpenChange }: { q: Question | null; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [data, setData] = useState<QuestionVariant | null>(null);
  const [loading, setLoading] = useState(false);
  const gen = async () => {
    if (!q) return;
    setLoading(true);
    setData(await api.generateVariant(q.id));
    setLoading(false);
  };
  useEffect(() => {
    setData(null);
    if (q) void gen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <Dialog
      open={!!q}
      onOpenChange={onOpenChange}
      size="lg"
      title={b.variantTitle}
      description={b.changed}
      footer={
        <>
          <Button variant="ghost" icon={<RefreshCw className="size-4" />} onClick={gen} disabled={loading}>{b.anotherVariant}</Button>
          <Button
            disabled={!data || loading}
            onClick={async () => {
              if (!data) return;
              await api.saveQuestions([data.variant]);
              void qc.invalidateQueries({ queryKey: ["questions"] });
              toast.success(b.variantSaved);
              onOpenChange(false);
            }}
          >
            {b.saveVariant}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 pb-4 md:grid-cols-[1fr_auto_1fr] md:items-stretch">
        <div className="rounded-[18px] border border-border p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{b.original}</p>
          {q && <p className="text-[15px]"><MathText text={q.text} /></p>}
          {q && <p className="mt-2 text-sm text-muted">{b.answer}: <MathText text={q.answer} /></p>}
        </div>
        <div className="grid place-items-center text-muted"><ChevronRight className="size-6 rotate-90 md:rotate-0" /></div>
        <div className="relative overflow-hidden rounded-[18px] border-2 border-primary/40 bg-primary-soft/20 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary-ink">{b.newVariant}</p>
          <AnimatePresence mode="wait">
            {loading || !data ? (
              <motion.div key="l" exit={{ opacity: 0 }} className="space-y-2" role="status" aria-label={t.common.loading}>
                <Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" />
              </motion.div>
            ) : (
              <motion.div key={data.variant.id + data.variant.text} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <p className="text-[15px]"><MathText text={data.variant.text} highlight={data.changed} /></p>
                <p className="mt-2 text-sm text-muted">{b.answer}: <MathText text={data.variant.answer} /></p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Dialog>
  );
}

function GenerateDialog({ open, onOpenChange, topic }: { open: boolean; onOpenChange: (v: boolean) => void; topic: TopicId | undefined }) {
  const qc = useQueryClient();
  const { data: topics } = useTopics();
  const [tp, setTp] = useState<TopicId>(topic ?? "fractions");
  const [count, setCount] = useState(5);
  const [diff, setDiff] = useState<Difficulty>(2);
  const [list, setList] = useState<Question[] | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (open) {
      setList(null);
      setTp(topic ?? "fractions");
    }
  }, [open, topic]);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={b.genTitle}
      footer={
        list ? (
          <>
            <Button variant="ghost" onClick={() => setList(null)}>{t.common.back}</Button>
            <Button
              disabled={!list.length}
              onClick={async () => {
                await api.saveQuestions(list);
                void qc.invalidateQueries({ queryKey: ["questions"] });
                toast.success(b.saved(list.length));
                onOpenChange(false);
              }}
            >
              {b.saveAll(list.length)}
            </Button>
          </>
        ) : (
          <Button
            icon={<Sparkles className="size-4" />}
            loading={loading}
            onClick={async () => {
              setLoading(true);
              setList(await api.generateQuestions(tp, count, diff));
              setLoading(false);
            }}
          >
            {b.generate}
          </Button>
        )
      }
    >
      {loading ? (
        <div className="flex flex-col items-center py-10 text-center" role="status">
          <Uchqun mood="thinking" size={96} />
          <p className="mt-3 font-medium">{b.generating}</p>
        </div>
      ) : list ? (
        <div className="pb-4">
          <p className="mb-3 text-sm text-muted">{b.genReview}</p>
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {list.map((q, i) => (
                <motion.li key={q.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.05 } }} exit={{ opacity: 0, x: 40 }} className="flex items-start gap-3 rounded-[14px] border border-border p-3">
                  <span className="flex-1 text-sm"><MathText text={q.text} /> <span className="text-muted">→ <MathText text={q.answer} /></span></span>
                  <Button size="icon" variant="ghost" aria-label={t.wizard.remove} onClick={() => setList(list.filter((x) => x.id !== q.id))}><X className="size-4" /></Button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>
      ) : (
        <div className="space-y-5 pb-4">
          <Select label={t.wizard.topic} value={tp} onChange={(e) => setTp(e.target.value as TopicId)} options={(topics ?? []).map((x) => ({ value: x.id, label: x.name }))} />
          <div>
            <p className="mb-2 text-sm font-semibold">{b.genCount}</p>
            <div className="flex gap-2">{[3, 5, 8, 10].map((n) => <Chip key={n} active={count === n} onClick={() => setCount(n)}>{n}</Chip>)}</div>
          </div>
          <Segmented label={b.difficulty} value={String(diff)} onChange={(v) => setDiff(Number(v) as Difficulty)} options={levels.map((l, i) => ({ value: String(i + 1), label: l }))} />
        </div>
      )}
    </Dialog>
  );
}

export default function BankPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const { data: topics } = useTopics();
  const grade = sp.get("grade") ? Number(sp.get("grade")) : undefined;
  const topic = (sp.get("topic") as TopicId | null) ?? undefined;
  const skill = sp.get("skill") ?? undefined;
  const diff = sp.get("diff") ? (Number(sp.get("diff")) as Difficulty) : undefined;
  const status = (sp.get("status") as QuestionStatus | null) ?? undefined;
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const filters: QuestionFilters = { grade, topic_id: topic, skill_id: skill, difficulty: diff, status, q: dq || undefined };
  const { data, isLoading, isError, refetch, isFetching } = useQuestions(filters);
  const { data: skills } = useQuery({ queryKey: ["skills", topic], queryFn: () => api.getSkills(topic!), enabled: !!topic });
  const [variantQ, setVariantQ] = useState<Question | null>(null);
  const [gen, setGen] = useState(false);
  const [sel, setSel] = useState<string[]>([]);

  const setF = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === "topic") next.delete("skill");
    if (k === "grade") {
      next.delete("topic");
      next.delete("skill");
    }
    setSp(next, { replace: true });
  };

  const gradeTopics = useMemo(() => (topics ?? []).filter((x) => !grade || x.grade === grade), [topics, grade]);
  const topicName = (id: TopicId) => topics?.find((x) => x.id === id)?.name ?? "";

  const addToHw = async () => {
    const [first] = await qc.fetchQuery({ queryKey: qk.classes, queryFn: api.getClasses });
    if (!first) return void toast.info("Avval sinf yarating");
    const qs = data?.filter((x) => sel.includes(x.id)) ?? [];
    // savollar bazasidan yangi uy vazifasi: tahrirlash sahifasida sinf va nomini tanlaysiz
    const task = useTasks.getState().save({
      kind: "homework",
      format: "written",
      class_id: first.id,
      title: b.title,
      problems: qs.map((x, i) => ({ problem_number: String(i + 1), problem_text: x.text, correct_answer: x.answer, solution_steps: [`Javob: ${x.answer}`], unreadable_parts: [], confidence: 0.99, approved: true })),
      question_count: 10,
      test_key: {},
    });
    toast.success(b.added(qs.length));
    nav(`/teacher/tasks/${task.id}/edit`);
  };

  return (
    <Page>
      <PageHeader
        title={b.title}
        subtitle={data ? b.subtitle(data.length) : undefined}
        action={<Button icon={<Sparkles className="size-4" />} onClick={() => setGen(true)}>{b.aiNew}</Button>}
      />

      <Card className="mb-5 space-y-4 p-4">
        <Input icon={<Search className="size-4" />} placeholder={b.search} aria-label={b.search} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select label={b.grade} value={grade ? String(grade) : ""} onChange={(e) => setF("grade", e.target.value || undefined)} options={[{ value: "", label: "5–11" }, ...[5, 6, 7, 8, 9, 10, 11].map((g) => ({ value: String(g), label: `${g}-sinf` }))]} />
          <Select label={t.wizard.topic} value={topic ?? ""} onChange={(e) => setF("topic", e.target.value || undefined)} options={[{ value: "", label: b.allTopics }, ...gradeTopics.map((x) => ({ value: x.id, label: x.name }))]} />
          <Select label="Koʻnikma" value={skill ?? ""} disabled={!topic} onChange={(e) => setF("skill", e.target.value || undefined)} options={[{ value: "", label: b.allSkills }, ...(skills ?? []).map((x) => ({ value: x.id, label: x.name }))]} />
          <Select label={b.difficulty} value={diff ? String(diff) : ""} onChange={(e) => setF("diff", e.target.value || undefined)} options={[{ value: "", label: b.anyDiff }, ...levels.map((l, i) => ({ value: String(i + 1), label: l }))]} />
          <Select label={b.status} value={status ?? ""} onChange={(e) => setF("status", e.target.value || undefined)} options={[{ value: "", label: b.anyStatus }, { value: "approved", label: t.wizard.approved }, { value: "draft", label: "Qoralama" }]} />
        </div>
      </Card>

      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : !data?.length ? (
        <EmptyState mood="thinking" title={b.empty} action={b.aiNew} onAction={() => setGen(true)} />
      ) : (
        <ul className={cn("grid gap-3 transition-opacity md:grid-cols-2", isFetching && "opacity-70")}>
          {data.map((x) => {
            const on = sel.includes(x.id);
            return (
              <motion.li key={x.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Card className={cn("flex h-full flex-col p-4 transition-colors", on && "!border-primary ring-2 ring-primary/25")}>
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={b.addToHw}
                      onClick={() => setSel(on ? sel.filter((s) => s !== x.id) : [...sel, x.id])}
                      className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-[8px] border-2", on ? "border-primary bg-primary-fill text-on-primary" : "border-border-strong")}
                    >
                      {on && <Check className="size-4" />}
                    </button>
                    <p className="flex-1 text-[15px] leading-relaxed"><MathText text={x.text} /></p>
                  </div>
                  <p className="mt-2 pl-10 text-sm text-muted">{b.answer}: <MathText text={x.answer} /></p>
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 pl-10">
                    <Badge size="sm">{x.grade}-sinf</Badge>
                    <Badge size="sm" tone="info">{topicName(x.topic_id)}</Badge>
                    <Badge size="sm" tone={diffTone(x.difficulty)}>{levels[x.difficulty - 1]}</Badge>
                    {x.status === "draft" ? (
                      <Button
                        size="sm"
                        variant="soft"
                        className="!min-h-8"
                        icon={<CheckCircle2 className="size-3.5" />}
                        onClick={async () => {
                          await api.updateQuestionStatus(x.id, "approved");
                          void qc.invalidateQueries({ queryKey: ["questions"] });
                          toast.success(b.approvedToast);
                        }}
                      >
                        {b.approve}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted">{b.used(x.used_count)}</span>
                    )}
                    <Button size="sm" variant="ghost" className="ml-auto" icon={<Shuffle className="size-4" />} onClick={() => setVariantQ(x)}>{b.variant}</Button>
                  </div>
                </Card>
              </motion.li>
            );
          })}
        </ul>
      )}

      <AnimatePresence>
        {sel.length > 0 && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} className="fixed inset-x-3 bottom-24 z-30 mx-auto flex max-w-xl items-center gap-2 rounded-[20px] border border-border bg-surface p-3 shadow-soft-lg lg:bottom-6">
            <span className="flex-1 pl-2 font-semibold">{b.selected(sel.length)}</span>
            <Button variant="ghost" size="sm" onClick={() => setSel([])}>{b.clear}</Button>
            <Button size="sm" variant="soft" icon={<Printer className="size-4" />} onClick={() => nav(`/teacher/paper/new?q=${sel.join(",")}`)}>{t.paper.print}</Button>
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => void addToHw()}>{b.addToHw}</Button>
          </motion.div>
        )}
      </AnimatePresence>

      <VariantDialog q={variantQ} onOpenChange={(v) => !v && setVariantQ(null)} />
      <GenerateDialog open={gen} onOpenChange={setGen} topic={topic} />
    </Page>
  );
}
