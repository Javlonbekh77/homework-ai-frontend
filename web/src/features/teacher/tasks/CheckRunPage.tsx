import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, ChevronDown, ChevronLeft, Plus, RefreshCcw, Search, Trash2, UserRound } from "lucide-react";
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
import { Dialog } from "@/design/ui/Dialog";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { AiStatus, aiErrorText } from "@/features/ai/AiStatus";
import { Dropzone } from "../assign/Dropzone";
import { PageHeader } from "../shared/bits";
import { StepNav } from "./parts";
import { listPath } from "./TaskCard";
import { checkKey } from "../paper/generate";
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
  const { data: paper } = useQuery({ queryKey: ["paper", task?.paper_id], queryFn: () => api.getPaper(task!.paper_id!), enabled: !!task?.paper_id });
  const variants = paper?.variants ?? [];
  /** variantli test: kim qaysi variantni yechgan */
  const [variantOf, setVariantOf] = useState<Record<string, number>>({});
  const [photos, setPhotos] = useState<Photo[]>([]);
  /** egasi almashtirilayotgan rasm (yuklanganlar ro'yxatidan) */
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageFor = useRef<string | null>(null);
  const pageInput = useRef<HTMLInputElement>(null);

  const byStudent = useMemo(() => {
    const m = new Map<string, number[]>();
    photos.forEach((p, i) => p.owner && m.set(p.owner, [...(m.get(p.owner) ?? []), i]));
    return m;
  }, [photos]);

  if (!task)
    return (
      <Page>
        <PageHeader title={k.runTitle} />
        <p className="text-muted">{t.common.notFoundBody}</p>
      </Page>
    );

  // navbatdagi rasm: almashtirilayotgan yoki birinchi egasiz rasm
  const curIdx = editIdx ?? photos.findIndex((p) => !p.owner);
  const cur = curIdx >= 0 ? photos[curIdx] : undefined;
  // tanlovda faqat hali rasmi yo'q o'quvchilar (+ almashtirilayotgan rasmning egasi)
  const free = (students ?? []).filter((st) => !byStudent.has(st.id) || st.id === cur?.owner);
  const left = (students ?? []).filter((st) => !byStudent.has(st.id)).length;

  const add = (fs: File[]) => {
    if (!fs.length) return;
    setPhotos((p) => [...p, ...fs.map((file) => ({ file, owner: null }))]);
    setEditIdx(null);
  };

  const pick = (sid: string) => {
    setPhotos((ps) => ps.map((p, i) => (i === curIdx ? { ...p, owner: sid } : p)));
    setPicking(false);
    setEditIdx(null);
  };

  const removePhoto = (i: number) => {
    setPhotos((ps) => ps.filter((_, j) => j !== i));
    setEditIdx(null);
  };

  const addPages = (fs: File[]) => {
    const owner = pageFor.current;
    if (!owner || !fs.length) return;
    setPhotos((p) => [...p, ...fs.map((file) => ({ file, owner }))]);
  };

  const assigned = photos.filter((p) => p.owner).length;
  const noVariant = variants.length > 1 ? [...byStudent.keys()].filter((sid) => variantOf[sid] === undefined).length : 0;

  const start = async () => {
    if (!students) return;
    setBusy(true);
    try {
      const files = Object.fromEntries([...byStudent].map(([sid, ix]) => [sid, ix.map((i) => photos[i].file)]));
      const job = await api.startCheckJob({
        kind: task.format === "test" ? "test" : "control",
        class_id: task.class_id,
        title: task.title,
        files_by_student: Object.fromEntries([...byStudent].map(([sid, ix]) => [sid, ix.length])),
        files,
        answer_key: task.format === "test" ? task.test_key : task.problems.map((p) => ({ problem_number: p.problem_number, correct_answer: plainAnswer(p.correct_answer) })),
        question_count: task.format === "test" ? task.question_count : undefined,
        keys_by_student: variants.length > 1 ? Object.fromEntries([...byStudent.keys()].map((sid) => [sid, checkKey(variants[variantOf[sid]])])) : undefined,
      });
      addPending({ job_id: job.id, task_id: task.id, title: task.title, class_name: job.class_name || cls?.name || "", class_id: task.class_id, started_at: job.started_at, photos: assigned });
      toast.success(k.started, { body: k.startedBody });
      nav("/teacher/pending");
    } catch (e) {
      toast.error(aiErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const owner = cur?.owner ? students?.find((s) => s.id === cur.owner) : undefined;

  return (
    <Page>
      <PageHeader
        back={
          <Link to={listPath(task)} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
            <ChevronLeft className="size-4" /> {k.toList}
          </Link>
        }
        title={<span className="inline-flex items-center gap-3">{task.title} <AiStatus /></span>}
        subtitle={`${cls?.name ?? ""} · ${k.format[task.format]} · ${task.format === "test" ? k.questions(task.question_count) : k.problems(task.problems.length)}`}
      />
      <input ref={pageInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addPages([...(e.target.files ?? [])]); e.target.value = ""; }} />

      <AnimatePresence mode="wait">
        <motion.div key={cur ? `p${curIdx}` : `drop${photos.length}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.18 }}>
          {cur ? (
            <Card className="p-4 md:p-6">
              <div className="mb-3 flex items-center gap-2">
                <Badge tone="primary" className="tnum">{k.photoOf(curIdx + 1, photos.length)}</Badge>
                <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" />} onClick={() => removePhoto(curIdx)}>{k.removePhoto}</Button>
              </div>
              <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:items-center">
                <div className="overflow-hidden rounded-[16px] border border-border bg-surface-2">
                  <img src={previewUrl(cur.file)} alt={k.photoOf(curIdx + 1, photos.length)} className="mx-auto max-h-[42vh] w-full object-contain md:max-h-[56vh]" />
                </div>
                <div className="space-y-2">
                  <p className="font-display text-lg font-semibold">{k.whose}</p>
                  {/* bitta tanlov: bosilganda sinf ro'yxati ochiladi */}
                  <button
                    type="button"
                    onClick={() => setPicking(true)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-[14px] border-2 border-primary/50 bg-surface px-3 text-left transition-colors hover:border-primary"
                  >
                    {owner ? <Avatar name={owner.full_name} color={owner.avatar_color} size={32} /> : <span className="grid size-8 place-items-center rounded-full bg-primary-soft text-primary-ink"><UserRound className="size-4" /></span>}
                    <span className={cn("min-w-0 flex-1 truncate font-semibold", !owner && "text-muted")}>{owner?.full_name ?? k.pickStudent}</span>
                    <ChevronDown className="size-5 text-muted" />
                  </button>
                  <p className="text-sm text-muted">{k.pickHint}</p>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="space-y-4 p-5 md:p-7">
              <Dropzone title={photos.length ? k.nextPhoto : k.runDrop} body={photos.length ? k.nextPhotoBody(left) : k.runDropBody} onFiles={add} />
              {photos.length > 0 && left === 0 && <p className="rounded-[14px] bg-success-soft/60 px-4 py-3 text-sm font-semibold text-success-ink">{k.allTaken}</p>}
            </Card>
          )}
        </motion.div>
      </AnimatePresence>

      {byStudent.size > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 font-display text-lg font-semibold">{k.uploaded(byStudent.size)}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            <AnimatePresence initial={false}>
              {[...byStudent].map(([sid, ix]) => {
                const st = students?.find((x) => x.id === sid);
                return (
                  <motion.li
                    key={sid}
                    layout
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    className="flex min-h-16 flex-wrap items-center gap-1.5 rounded-[14px] border border-success/40 bg-success-soft/30 px-3 py-2"
                  >
                    <Avatar name={st?.full_name ?? "?"} color={st?.avatar_color} size={32} />
                    <span className="ml-1.5 min-w-0 flex-1 truncate font-medium">{st?.full_name}</span>
                    {ix.map((i) => (
                      <span key={i} className="relative size-9 shrink-0 overflow-hidden rounded-[8px] border border-border">
                        <img src={previewUrl(photos[i].file)} alt="" className="size-full object-cover" />
                      </span>
                    ))}
                    <Button size="icon" variant="ghost" className="size-9 min-h-9 shrink-0" aria-label={k.addPage} title={k.addPage} onClick={() => { pageFor.current = sid; pageInput.current?.click(); }}>
                      <Plus className="size-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="size-9 min-h-9 shrink-0" aria-label={k.change} title={k.change} onClick={() => { setEditIdx(ix[0]); setPicking(true); }}>
                      <RefreshCcw className="size-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="size-9 min-h-9 shrink-0" aria-label={k.removePhoto} title={k.removePhoto} onClick={() => setPhotos((ps) => ps.filter((p) => p.owner !== sid))}>
                      <Trash2 className="size-4" />
                    </Button>
                    {variants.length > 1 && (
                      <div className="flex w-full items-center gap-1.5" role="radiogroup" aria-label={t.paper.whichVariant}>
                        <span className="mr-1 text-sm text-muted">{t.paper.whichVariant}</span>
                        {variants.map((_, i) => (
                          <button key={i} type="button" role="radio" aria-checked={variantOf[sid] === i} aria-label={t.paper.variant(i + 1)} onClick={() => setVariantOf((x) => ({ ...x, [sid]: i }))}
                            className={cn("grid size-10 place-items-center rounded-full font-bold tnum", variantOf[sid] === i ? "bg-primary-fill text-on-primary" : "bg-surface")}>{i + 1}</button>
                        ))}
                      </div>
                    )}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <Dialog open={picking && !!cur} onOpenChange={(v) => { setPicking(v); if (!v) setEditIdx(null); }} size="sm" title={k.pickStudent} description={k.nextPhotoBody(left)}>
        <div className="pb-4">
          {students ? <StudentPicker students={free} photos={photos} value={cur?.owner ?? null} onPick={pick} /> : <Skeleton className="h-80" />}
        </div>
      </Dialog>

      {assigned > 0 ? (
        <StepNav onNext={() => void start()} nextLabel={noVariant ? t.paper.needVariant(noVariant) : k.startN(assigned)} fire loading={busy} nextDisabled={noVariant > 0 || (!!task.paper_id && !paper)} hint={k.photosCount(assigned, byStudent.size)} />
      ) : (
        photos.length === 0 && (
          <div className="mt-4 flex justify-center">
            <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => nav(listPath(task))}>{k.toList}</Button>
          </div>
        )
      )}
    </Page>
  );
}
