import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, ClipboardList, ImagePlus, Wand2, Keyboard } from "lucide-react";
import { api } from "@/data/api";
import { useClasses } from "@/data/hooks";
import type { HomeworkKind } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Chip, Badge } from "@/design/ui/Badge";
import { Avatar } from "@/design/ui/Avatar";
import { Button } from "@/design/ui/Button";
import { Skeleton } from "@/design/ui/Skeleton";
import { Segmented } from "@/design/ui/Tabs";
import { ProgressBar } from "@/design/ui/Progress";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { Dropzone } from "./Dropzone";
import { StepNav } from "./HomeworkFlow";
import { useWizard } from "./wizardStore";
import { t } from "@/i18n";

const w = t.wizard;
const OPTIONS = ["A", "B", "C", "D"];

function UploadStep() {
  const s = useWizard();
  const classId = s.checkClassId ?? "c-8b";
  const { data: students, isLoading } = useQuery({ queryKey: ["classStudents", classId], queryFn: () => api.getClassStudents(classId) });
  const done = Object.values(s.uploads).filter(Boolean).length;
  const add = (id: string, n = 1) => s.set({ uploads: { ...useWizard.getState().uploads, [id]: (useWizard.getState().uploads[id] ?? 0) + n } });
  return (
    <div className="space-y-5">
      <Dropzone
        compact
        title={w.dropAll}
        body={w.dropAllBody}
        onFiles={(names) => {
          if (!students) return;
          const next = { ...s.uploads };
          names.forEach((_, i) => {
            const st = students[i % students.length];
            next[st.id] = (next[st.id] ?? 0) + 1;
          });
          s.set({ uploads: next });
          toast.success(w.distributed(names.length));
        }}
      >
        <Button
          variant="ghost"
          onClick={() => {
            if (!students) return;
            const next: Record<string, number> = {};
            students.forEach((st, i) => i % 9 !== 4 && (next[st.id] = 1 + (i % 2)));
            s.set({ uploads: next });
            toast.success(w.distributed(Object.values(next).reduce((a, b) => a + b, 0)));
          }}
        >
          {w.sample}
        </Button>
      </Dropzone>
      <div className="flex items-center gap-3">
        <p className="text-sm font-semibold">{w.studentsUpload}</p>
        <div className="flex-1"><ProgressBar value={students ? done / students.length : 0} tone="success" height={6} label={w.uploaded(done, students?.length ?? 0)} /></div>
        <span className="text-sm font-semibold text-muted tnum">{w.uploaded(done, students?.length ?? 0)}</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {isLoading || !students
          ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14" />)
          : students.map((st) => {
              const n = s.uploads[st.id] ?? 0;
              return (
                <li key={st.id} className={cn("flex min-h-14 items-center gap-3 rounded-[14px] border px-3 py-2 transition-colors", n ? "border-success/40 bg-success-soft/30" : "border-border")}>
                  <Avatar name={st.full_name} color={st.avatar_color} size={32} />
                  <span className="min-w-0 flex-1 truncate font-medium">{st.full_name}</span>
                  <AnimatePresence mode="wait">
                    {n > 0 ? (
                      <motion.span key="ok" initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex items-center gap-1 text-sm font-semibold text-success-ink">
                        <Check className="size-4" /> {n}
                      </motion.span>
                    ) : null}
                  </AnimatePresence>
                  <Button size="sm" variant="ghost" icon={<ImagePlus className="size-4" />} onClick={() => add(st.id)} aria-label={`${w.addPhoto}: ${st.full_name}`}>
                    <span className="hidden sm:inline">{w.addPhoto}</span>
                  </Button>
                </li>
              );
            })}
      </ul>
    </div>
  );
}

function KeyStep({ kind }: { kind: HomeworkKind }) {
  const s = useWizard();
  if (kind === "control")
    return (
      <div className="flex items-center gap-4 rounded-[18px] bg-surface-2 p-5">
        <span className="grid size-12 place-items-center rounded-[14px] bg-primary-soft text-primary-ink"><Wand2 className="size-6" /></span>
        <p className="text-[15px]">{w.controlKeyNote}</p>
      </div>
    );
  return (
    <div className="space-y-5">
      <Segmented
        label={w.testKey}
        value={s.testKeyMode}
        onChange={(v) => s.set({ testKeyMode: v })}
        options={[
          { value: "ai", label: w.testKeyAi },
          { value: "manual", label: w.testKeyManual },
        ]}
      />
      {s.testKeyMode === "ai" ? (
        <div className="flex items-center gap-4 rounded-[18px] bg-surface-2 p-5">
          <span className="grid size-12 place-items-center rounded-[14px] bg-primary-soft text-primary-ink"><Wand2 className="size-6" /></span>
          <p className="text-[15px]">{w.keyAi.body}</p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Keyboard className="size-5 text-muted" />
            <span className="text-sm font-semibold">{w.questionsCount}</span>
            <div className="flex flex-wrap gap-1.5">
              {[10, 15, 20, 25].map((n) => <Chip key={n} active={s.questionCount === n} onClick={() => s.set({ questionCount: n })}>{n}</Chip>)}
            </div>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: s.questionCount }).map((_, i) => {
              const q = String(i + 1);
              return (
                <li key={q} className="flex items-center gap-2 rounded-[14px] bg-surface-2 px-3 py-1.5">
                  <span className="w-6 font-display text-sm font-bold tnum">{q}.</span>
                  <div className="flex gap-1" role="radiogroup" aria-label={`${q}-savol`}>
                    {OPTIONS.map((o) => (
                      <button
                        key={o}
                        type="button"
                        role="radio"
                        aria-checked={s.testKey[q] === o}
                        onClick={() => s.set({ testKey: { ...s.testKey, [q]: o } })}
                        className={cn("grid size-10 place-items-center rounded-full text-sm font-bold transition-colors", s.testKey[q] === o ? "bg-primary-fill text-on-primary" : "bg-surface hover:bg-surface-3")}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

export function CheckFlow({ kind, onExit }: { kind: Exclude<HomeworkKind, "homework" | "dictation">; onExit: () => void }) {
  const s = useWizard();
  const nav = useNavigate();
  const { data: classes } = useClasses();
  const [starting, setStarting] = useState(false);
  const step = s.step;
  const cls = classes?.find((c) => c.id === s.checkClassId);
  const uploadsCount = Object.values(s.uploads).filter(Boolean).length;

  const start = async () => {
    setStarting(true);
    const job = await api.startCheckJob({
      kind,
      class_id: s.checkClassId ?? "c-8b",
      title: kind === "test" ? w.types.test.title : w.types.control.title,
      files_by_student: s.uploads,
      answer_key: s.testKeyMode === "manual" ? s.testKey : undefined,
    });
    setStarting(false);
    s.reset();
    nav(`/teacher/checking/${job.id}`);
  };

  const manualIncomplete = kind === "test" && s.testKeyMode === "manual" && Object.keys(s.testKey).filter((k) => Number(k) <= s.questionCount).length < s.questionCount;

  return (
    <div>
      {kind === "test" && step === 0 && (
        <Card className="mb-5 flex flex-wrap items-center gap-4 p-4">
          <div className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-info-soft text-info-ink">
            <ClipboardList className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{t.sheets.wizardTitle}</div>
            <p className="text-sm text-muted">{t.sheets.wizardBody}</p>
          </div>
          <Button variant="secondary" onClick={() => nav(`/teacher/tests/new${s.checkClassId ? `?class=${s.checkClassId}` : ""}`)}>{t.sheets.create}</Button>
        </Card>
      )}
      <ol className="mb-6 flex gap-1.5 overflow-x-auto" aria-label={w.title}>
        {w.checkSteps.slice(0, 3).map((st, i) => (
          <li key={st} className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold", i === step ? "bg-text text-bg" : i < step ? "bg-success-soft text-success-ink" : "bg-surface-2 text-muted")} aria-current={i === step ? "step" : undefined}>
            <span className="grid size-5 place-items-center rounded-full bg-surface/30 text-xs">{i < step ? <Check className="size-3" /> : i + 1}</span>
            {st}
          </li>
        ))}
      </ol>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
          <Card className="p-5 md:p-7">
            {step === 0 && (
              <div>
                <h2 className="mb-4 font-display text-lg font-semibold">{w.pickClass}</h2>
                <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label={w.pickClass}>
                  {classes?.map((c) => (
                    <motion.button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={s.checkClassId === c.id}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => s.set({ checkClassId: c.id, uploads: {} })}
                      className={cn("card p-5 text-left", s.checkClassId === c.id && "!border-primary ring-2 ring-primary/30")}
                    >
                      <p className="font-display text-2xl font-bold">{c.name}</p>
                      <p className="mt-1 text-sm text-muted">{c.subject} · {t.common.students(c.student_count)}</p>
                    </motion.button>
                  )) ?? <Skeleton className="h-24" />}
                </div>
              </div>
            )}
            {step === 1 && (
              <>
                <div className="mb-4 flex items-center gap-2">
                  <h2 className="font-display text-lg font-semibold">{w.studentsUpload}</h2>
                  {cls && <Badge>{cls.name}</Badge>}
                </div>
                <UploadStep />
              </>
            )}
            {step === 2 && (
              <>
                <h2 className="mb-4 font-display text-lg font-semibold">{kind === "test" ? w.testKey : w.keyTitle}</h2>
                <KeyStep kind={kind} />
              </>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>
      <StepNav
        onBack={() => (step === 0 ? onExit() : s.set({ step: step - 1 }))}
        onNext={step === 2 ? start : () => s.set({ step: step + 1 })}
        nextLabel={step === 2 ? w.sendToCheck : undefined}
        fire={step === 2}
        loading={starting}
        nextDisabled={(step === 0 && !s.checkClassId) || (step === 1 && uploadsCount === 0) || (step === 2 && manualIncomplete)}
      />
    </div>
  );
}
