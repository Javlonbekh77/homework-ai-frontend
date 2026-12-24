import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Check, Keyboard, ListChecks, X } from "lucide-react";
import { api } from "@/data/api";
import { useStudentTasks } from "@/data/hooks";
import type { StudentTask } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Segmented } from "@/design/ui/Tabs";
import { Skeleton, SkeletonPage } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { TextbookSvg } from "@/design/Notebook";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { Dropzone } from "@/features/teacher/assign/Dropzone";
import { TaskRow } from "../shared";
import { AiStatus, aiErrorText } from "@/features/ai/AiStatus";
import { previewUrl } from "@/data/api/uploads";
import { t } from "@/i18n";

const s = t.student.submit;
type Mode = "photo" | "test" | "text";
const OPTIONS = ["A", "B", "C", "D"];

function Picker() {
  const { data, isLoading, isError, refetch } = useStudentTasks();
  const open = (data ?? []).filter((x) => x.state === "new" || x.state === "overdue");
  return (
    <Page className="mx-auto max-w-3xl">
      <h1 className="mb-1 font-display text-2xl font-bold md:text-3xl">{s.title}</h1>
      <p className="mb-5 text-muted">{s.pick}</p>
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-[76px]" />)}</div>
      ) : !open.length ? (
        <EmptyState mood="victory" title={t.student.tasks.empty.new} />
      ) : (
        <ul className="space-y-3">{open.map((task) => <li key={task.homework.id}><TaskRow task={task} to={`/student/submit/${task.homework.id}`} /></li>)}</ul>
      )}
    </Page>
  );
}

function Checking({ onDone, real }: { onDone: () => void; real: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    // haqiqiy rasm: AI natijasi allaqachon keldi — bosqichlarni tez koʻrsatamiz
    const k = real ? 0.4 : 1;
    const ids = [window.setTimeout(() => setStep(1), 900 * k), window.setTimeout(() => setStep(2), 1800 * k), window.setTimeout(() => setStep(3), 2700 * k), window.setTimeout(onDone, 3300 * k)];
    return () => ids.forEach(clearTimeout);
  }, [onDone, real]);
  return (
    <div className="flex flex-col items-center py-10 text-center" role="status" aria-live="polite">
      <motion.div animate={step < 3 ? { y: [0, -8, 0] } : { scale: [1, 1.15, 1] }} transition={{ duration: 1, repeat: step < 3 ? Infinity : 0 }}>
        <Uchqun mood={step < 3 ? "thinking" : "victory"} size={120} />
      </motion.div>
      <p className="mt-4 font-display text-xl font-bold">{step < 3 ? s.checking : s.done}</p>
      <ol className="mt-6 w-full max-w-xs space-y-3 text-left">
        {s.checkingSteps.map((st, i) => (
          <li key={st} className="flex items-center gap-3">
            <span className={cn("grid size-7 place-items-center rounded-full border-2 transition-colors", i < step ? "border-success bg-success text-white" : i === step ? "border-primary" : "border-border")}>
              {i < step ? <Check className="size-4" /> : i === step ? <span className="size-2 animate-ping rounded-full bg-primary" /> : null}
            </span>
            <span className={i <= step ? "font-medium" : "text-muted"}>{st}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Flow({ task }: { task: StudentTask }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const hw = task.homework;
  const problems = hw.approved_answer_key?.problems ?? [];
  const [mode, setMode] = useState<Mode>(hw.kind === "test" || problems.some((p) => p.problem_text.includes("\nA) ")) ? "test" : "photo");
  // savollardan tuzilgan test: matni va variantlari shu yerda oʻqiladi
  const textOf = Object.fromEntries(problems.filter((p) => p.problem_text.includes("\nA) ")).map((p) => [p.problem_number, p.problem_text]));
  const [pages, setPages] = useState<{ name: string; file?: File }[]>([]);
  const [secs, setSecs] = useState(0);
  const files = pages.flatMap((p) => (p.file ? [p.file] : []));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<"edit" | "sending" | "checking">("edit");
  const [subId, setSubId] = useState<string | null>(null);
  const answered = Object.values(answers).filter(Boolean).length;
  const ready = mode === "photo" ? pages.length > 0 : answered > 0;

  useEffect(() => {
    if (phase !== "sending") return;
    setSecs(0);
    const id = window.setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const send = async () => {
    setPhase("sending");
    let sub;
    try {
      // haqiqiy daftar suratlari lokal AI'da tekshiriladi (10–60 s)
      sub = await api.submitTask(hw.id, mode === "photo" ? { pages: pages.length, files } : { answers });
    } catch (e) {
      setPhase("edit");
      toast.error(aiErrorText(e));
      return;
    }
    setSubId(sub.id);
    setPhase("checking");
    toast.xp(s.xpToast(20));
    void qc.invalidateQueries({ queryKey: ["studentTasks"] });
    void qc.invalidateQueries({ queryKey: ["studentHome"] });
  };

  if (phase === "checking") return <Checking real={files.length > 0} onDone={() => nav(`/student/results/${subId}`, { replace: true })} />;

  return (
    <div className="space-y-5 pb-28">
      <div>
        <p className="text-sm font-semibold text-primary-ink">{s.title}</p>
        <h1 className="font-display text-2xl font-bold">{hw.title}</h1>
      </div>
      <Segmented<Mode>
        label={s.title}
        value={mode}
        onChange={setMode}
        options={[
          { value: "photo", label: <span className="flex items-center gap-1.5"><Camera className="hidden size-4 sm:block" />{s.modes.photo}</span> },
          { value: "test", label: <span className="flex items-center gap-1.5"><ListChecks className="hidden size-4 sm:block" />{s.modes.test}</span> },
          { value: "text", label: <span className="flex items-center gap-1.5"><Keyboard className="hidden size-4 sm:block" />{s.modes.text}</span> },
        ]}
      />
      <AnimatePresence mode="wait">
        <motion.div key={mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
          {mode === "photo" && (
            <div className="space-y-4">
              <Dropzone title={s.photoTitle} body={s.photoBody} onFiles={(fs) => setPages((p) => [...p, ...fs.map((file) => ({ name: file.name, file }))])}>
                <Button variant="ghost" onClick={() => setPages((p) => [...p, { name: `sahifa-${p.length + 1}.jpg` }])}>{t.wizard.sample}</Button>
              </Dropzone>
              {files.length > 0 && <AiStatus />}
              <ul className="flex flex-wrap justify-center gap-2 text-sm text-muted">
                {s.tips.map((tip) => <li key={tip} className="flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5"><Check className="size-3.5 text-success" />{tip}</li>)}
              </ul>
              {pages.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  <AnimatePresence>
                    {pages.map((p, i) => (
                      <motion.div key={`${p.name}-${i}`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="relative w-24 overflow-hidden rounded-[12px] border border-border shadow-soft">
                        {p.file ? <img src={previewUrl(p.file)} alt={p.name} className="aspect-[3/4] w-full object-cover" /> : <TextbookSvg seed={i + 7} className="h-auto w-full" />}
                        <span className="absolute bottom-1 left-1 rounded-full bg-surface/90 px-1.5 text-[11px] font-bold">{i + 1}</span>
                        <button type="button" aria-label={t.wizard.remove} onClick={() => setPages(pages.filter((_, k) => k !== i))} className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-surface/90 shadow">
                          <X className="size-4" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          )}
          {mode === "test" && (
            <Card className="p-4">
              <p className="mb-3 font-display font-semibold">{s.testTitle}</p>
              <ol className="grid gap-2 sm:grid-cols-2">
                {(problems.length ? problems.map((p) => p.problem_number) : Array.from({ length: 10 }, (_, i) => String(i + 1))).map((n) => (
                  <li key={n} className="flex flex-wrap items-center gap-x-3 rounded-[14px] bg-surface-2 px-3 py-1.5">
                    {textOf[n] && <p className="w-full whitespace-pre-line py-1.5 text-[15px]"><MathText text={textOf[n]} /></p>}
                    <span className="w-9 font-display font-bold tnum">{n}.</span>
                    <div className="flex gap-1.5" role="radiogroup" aria-label={`${n}-savol`}>
                      {OPTIONS.map((o) => (
                        <motion.button
                          key={o}
                          type="button"
                          role="radio"
                          aria-checked={answers[n] === o}
                          whileTap={{ scale: 0.85 }}
                          onClick={() => setAnswers({ ...answers, [n]: o })}
                          className={cn("grid size-11 place-items-center rounded-full font-bold transition-colors", answers[n] === o ? "bg-primary-fill text-on-primary" : "bg-surface hover:bg-surface-3")}
                        >
                          {o}
                        </motion.button>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          {mode === "text" && (
            <Card className="p-4">
              <p className="mb-3 font-display font-semibold">{s.textTitle}</p>
              <ol className="space-y-3">
                {problems.map((p) => (
                  <li key={p.problem_number} className="rounded-[14px] bg-surface-2 p-3">
                    <p className="whitespace-pre-line text-[15px]"><b className="mr-1.5 font-display text-primary-ink">{p.problem_number}.</b><MathText text={p.problem_text} /></p>
                    <input
                      aria-label={`${p.problem_number} ${s.answerPh}`}
                      placeholder={s.answerPh}
                      value={answers[p.problem_number] ?? ""}
                      onChange={(e) => setAnswers({ ...answers, [p.problem_number]: e.target.value })}
                      className="mt-2 h-11 w-full rounded-[12px] border border-border bg-surface px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                    />
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>

      <div className="fixed inset-x-0 bottom-20 z-20 px-4 lg:bottom-6 lg:left-auto lg:right-8 lg:px-0">
        <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-[20px] border border-border bg-surface/95 p-3 shadow-soft-lg backdrop-blur-xl lg:w-[420px]">
          <span className="flex-1 pl-2 text-sm font-semibold text-muted tnum">
            {phase === "sending" && files.length ? t.ai.reading(secs) : mode === "photo" ? s.pages(pages.length) : s.answered(answered, problems.length || 10)}
          </span>
          <Button variant="fire" size="lg" loading={phase === "sending"} disabled={!ready} onClick={send}>{s.send}</Button>
        </div>
      </div>
    </div>
  );
}

export default function SubmitPage() {
  const { id } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["studentTask", id], queryFn: () => api.getStudentTask(id!), enabled: !!id });
  if (!id) return <Picker />;
  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;
  return (
    <Page className="mx-auto max-w-3xl">
      <Flow task={data} />
    </Page>
  );
}
