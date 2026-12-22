import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, ChevronLeft, ImagePlus, Search, Trash2, Wand2 } from "lucide-react";
import { api } from "@/data/api";
import { previewUrl } from "@/data/api/uploads";
import { useClasses } from "@/data/hooks";
import type { Student } from "@/data/types";
import { Page } from "@/design/motion";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Avatar } from "@/design/ui/Avatar";
import { Input } from "@/design/ui/Field";
import { Skeleton } from "@/design/ui/Skeleton";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { AiStatus, aiErrorText } from "@/features/ai/AiStatus";
import { Dropzone } from "../assign/Dropzone";
import { PageHeader } from "../shared/bits";
import { StepNav, StepPills } from "./parts";
import { listPath } from "./TaskCard";
import { plainAnswer, useTasks } from "./taskStore";
import { t } from "@/i18n";

const k = t.tasks;

interface Photo {
  file: File;
  owner: string | null;
}

function StudentPicker({ students, photos, value, onPick }: { students: Student[]; photos: Photo[]; value: string | null; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const list = students.filter((s) => s.full_name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex h-full flex-col">
      <Input icon={<Search className="size-4" />} placeholder={t.teacher.cls.searchStudent} aria-label={t.teacher.cls.searchStudent} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 max-h-[52vh] flex-1 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label={k.whose}>
        {list.map((st) => {
          const n = photos.filter((p) => p.owner === st.id).length;
          const on = value === st.id;
          return (
            <li key={st.id}>
              <button
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onPick(st.id)}
                className={cn("flex min-h-12 w-full items-center gap-3 rounded-[12px] border px-2.5 text-left transition-colors", on ? "border-primary bg-primary-soft/60" : "border-transparent hover:bg-surface-2")}
              >
                <Avatar name={st.full_name} color={st.avatar_color} size={32} />
                <span className="min-w-0 flex-1 truncate font-medium">{st.full_name}</span>
                {n > 0 && <Badge size="sm" tone="success" icon={<Check className="size-3" />}>{n}</Badge>}
                {on && <Check className="size-5 text-primary-ink" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function CheckRunPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const task = useTasks((s) => s.tasks.find((x) => x.id === id));
  const addPending = useTasks((s) => s.addPending);
  const { data: classes } = useClasses();
  const cls = classes?.find((c) => c.id === task?.class_id);
  const { data: students } = useQuery({ queryKey: ["classStudents", task?.class_id], queryFn: () => api.getClassStudents(task!.class_id), enabled: !!task });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<"upload" | "assign" | "summary">("upload");
  const [busy, setBusy] = useState(false);
  const more = useRef<HTMLInputElement>(null);

  const byStudent = useMemo(() => {
    const m = new Map<string, File[]>();
    photos.forEach((p) => p.owner && m.set(p.owner, [...(m.get(p.owner) ?? []), p.file]));
    return m;
  }, [photos]);
  const unassigned = photos.filter((p) => !p.owner).length;

  // klaviatura: Enter — davom etish
  useEffect(() => {
    if (phase !== "assign") return;
    const on = (e: KeyboardEvent) => {
      if (e.key === "Enter" && photos[idx]?.owner && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  if (!task)
    return (
      <Page>
        <PageHeader title={k.runTitle} />
        <p className="text-muted">{t.common.notFoundBody}</p>
      </Page>
    );

  const add = (fs: File[]) => {
    if (!fs.length) return;
    const first = photos.length;
    setPhotos((p) => [...p, ...fs.map((file) => ({ file, owner: null }))]);
    setIdx(first);
    setPhase("assign");
  };

  function advance() {
    const next = photos.findIndex((p, i) => i > idx && !p.owner);
    const any = photos.findIndex((p) => !p.owner);
    const to = next >= 0 ? next : any >= 0 && any !== idx ? any : -1;
    if (to >= 0) setIdx(to);
    else setPhase("summary");
  }

  const pick = (sid: string) => setPhotos((ps) => ps.map((p, i) => (i === idx ? { ...p, owner: sid } : p)));

  const removePhoto = (i: number) => {
    const rest = photos.filter((_, j) => j !== i);
    setPhotos(rest);
    if (!rest.length) setPhase("upload");
    else setIdx(Math.min(i, rest.length - 1));
  };

  const start = async () => {
    if (!students) return;
    setBusy(true);
    try {
      const files = Object.fromEntries(byStudent);
      const job = await api.startCheckJob({
        kind: task.format === "test" ? "test" : "control",
        class_id: task.class_id,
        title: task.title,
        files_by_student: Object.fromEntries([...byStudent].map(([sid, f]) => [sid, f.length])),
        files,
        answer_key: task.format === "test" ? task.test_key : task.problems.map((p) => ({ problem_number: p.problem_number, correct_answer: plainAnswer(p.correct_answer) })),
        question_count: task.format === "test" ? task.question_count : undefined,
      });
      addPending({ job_id: job.id, task_id: task.id, title: task.title, class_name: job.class_name || cls?.name || "", started_at: job.started_at });
      toast.success(k.started, { body: k.startedBody });
      nav("/teacher/pending");
    } catch (e) {
      toast.error(aiErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const cur = photos[idx];
  const stepIdx = phase === "upload" ? 0 : phase === "assign" ? 1 : 2;

  return (
    <Page>
      <PageHeader
        back={
          <Link to={listPath(task)} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
            <ChevronLeft className="size-4" /> {k.toList}
          </Link>
        }
        title={`${task.title}`}
        subtitle={`${cls?.name ?? ""} · ${k.format[task.format]} · ${task.format === "test" ? k.questions(task.question_count) : k.problems(task.problems.length)}`}
      />
      <StepPills steps={[k.runDrop, k.whose, k.summary]} current={stepIdx} />
      <input ref={more} type="file" accept="image/*" multiple hidden onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />

      <AnimatePresence mode="wait">
        <motion.div key={phase + (phase === "assign" ? idx : "")} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }}>
          {phase === "upload" && (
            <Card className="space-y-5 p-5 md:p-7">
              <AiStatus />
              <Dropzone title={k.runDrop} body={k.runDropBody} onFiles={add} />
              {photos.length > 0 && <Button variant="secondary" onClick={() => setPhase("summary")}>{k.summary}</Button>}
            </Card>
          )}

          {phase === "assign" && cur && (
            <Card className="p-4 md:p-6">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge tone="primary" className="tnum">{k.photoOf(idx + 1, photos.length)}</Badge>
                {unassigned > 0 && <span className="text-sm text-muted">{k.unassigned(unassigned)}</span>}
                <div className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" icon={<ImagePlus className="size-4" />} onClick={() => more.current?.click()}><span className="hidden sm:inline">{k.addMore}</span></Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => removePhoto(idx)} aria-label={k.skipPhoto}><span className="hidden sm:inline">{k.skipPhoto}</span></Button>
                </div>
              </div>
              <div className="grid gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                <div className="overflow-hidden rounded-[16px] border border-border bg-surface-2">
                  <img src={previewUrl(cur.file)} alt={k.photoOf(idx + 1, photos.length)} className="mx-auto max-h-[42vh] w-full object-contain md:max-h-[62vh]" />
                </div>
                <div>
                  <p className="mb-3 font-display text-lg font-semibold">{k.whose}</p>
                  {students ? <StudentPicker students={students} photos={photos} value={cur.owner} onPick={pick} /> : <Skeleton className="h-80" />}
                </div>
              </div>
              {photos.length > 1 && (
                <div className="scrollbar-none mt-4 flex gap-2 overflow-x-auto pb-1">
                  {photos.map((p, i) => (
                    <button key={i} type="button" onClick={() => setIdx(i)} aria-label={k.photoOf(i + 1, photos.length)} className={cn("relative size-16 shrink-0 overflow-hidden rounded-[10px] border-2", i === idx ? "border-primary" : p.owner ? "border-success/60" : "border-border")}>
                      <img src={previewUrl(p.file)} alt="" className="size-full object-cover" />
                      {p.owner && <span className="absolute bottom-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-success text-white"><Check className="size-3" /></span>}
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}

          {phase === "summary" && (
            <Card className="p-5 md:p-7">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <span className="grid size-12 place-items-center rounded-[14px] bg-primary-soft text-primary-ink"><Wand2 className="size-6" /></span>
                <div className="mr-auto">
                  <p className="font-display text-lg font-semibold">{k.summary}</p>
                  <p className="text-sm text-muted">{k.summaryBody(byStudent.size, photos.length - unassigned)}</p>
                </div>
                <Button variant="secondary" icon={<ImagePlus className="size-4" />} onClick={() => more.current?.click()}>{k.addMore}</Button>
              </div>
              {unassigned > 0 && (
                <button type="button" onClick={() => { setIdx(photos.findIndex((p) => !p.owner)); setPhase("assign"); }} className="mb-4 w-full rounded-[14px] bg-gold-soft px-4 py-3 text-left text-sm font-semibold text-gold-ink">
                  {k.unassigned(unassigned)} — {k.change}
                </button>
              )}
              <ul className="grid gap-2 sm:grid-cols-2">
                {[...(students ?? [])].sort((a, b) => Number(byStudent.has(b.id)) - Number(byStudent.has(a.id))).map((st) => {
                  const fs = photos.map((p, i) => ({ ...p, i })).filter((p) => p.owner === st.id);
                  return (
                    <li key={st.id} className={cn("flex min-h-14 items-center gap-3 rounded-[14px] border px-3 py-2", fs.length ? "border-success/40 bg-success-soft/30" : "border-border opacity-70")}>
                      <Avatar name={st.full_name} color={st.avatar_color} size={32} />
                      <span className="min-w-0 flex-1 truncate font-medium">{st.full_name}</span>
                      {fs.length === 0 && <span className="text-xs text-muted">{k.noPhoto}</span>}
                      {fs.map((p) => (
                        <button key={p.i} type="button" title={k.change} onClick={() => { setIdx(p.i); setPhase("assign"); }} className="size-10 shrink-0 overflow-hidden rounded-[8px] border border-border">
                          <img src={previewUrl(p.file)} alt="" className="size-full object-cover" />
                        </button>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>

      {phase === "assign" && (
        <StepNav
          onBack={idx > 0 ? () => setIdx(idx - 1) : () => setPhase("upload")}
          onNext={advance}
          nextLabel={k.continue}
          nextDisabled={!cur?.owner}
          hint={cur?.owner ? students?.find((s) => s.id === cur.owner)?.full_name : k.whose}
        />
      )}
      {phase === "summary" && (
        <StepNav onBack={() => setPhase("assign")} onNext={() => void start()} nextLabel={k.start} fire loading={busy} nextDisabled={byStudent.size === 0} />
      )}
      {phase === "upload" && photos.length === 0 && (
        <div className="mt-4 flex justify-center">
          <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => nav(listPath(task))}>{k.toList}</Button>
        </div>
      )}
    </Page>
  );
}
