import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ClipboardCheck, Plus, Printer, RefreshCw, Save, Send, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/data/api";
import { useClasses, useTopics } from "@/data/hooks";
import type { Difficulty, Paper, PaperQuestion, TopicId } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Chip } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { Input, Switch, Textarea } from "@/design/ui/Field";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { Segmented } from "@/design/ui/Tabs";
import { toast } from "@/design/ui/Toast";
import { ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { Page } from "@/design/motion";
import { PageHeader } from "../shared/bits";
import { checkPath, listPath, SendDialog } from "../tasks/TaskCard";
import { OPTIONS, useTasks, type TaskKind, type TeacherTask } from "../tasks/taskStore";
import { fromBank, letterKey, pick, plain, toProblems, toVariants } from "./generate";
import { PaperPreview, PaperPrint, type Look } from "./PaperSheet";
import { t } from "@/i18n";

const k = t.paper;
const COUNTS = [5, 10, 15, 20, 25, 30];
type Fmt = "test" | "written";
type Labels = Pick<Paper, "header_left" | "header_right" | "watermark" | "with_key">;
const NO_LABELS: Labels = { header_left: "", header_right: "", watermark: "", with_key: true };

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Bitta savolni oʻzgartirish yoki oʻz savolini qoʻshish */
function QuestionDialog({ q, test, isNew, onClose, onSave, onReplace, onRemove }: {
  q: PaperQuestion; test: boolean; isNew: boolean; onClose: () => void; onSave: (q: PaperQuestion) => void; onReplace: () => void; onRemove: () => void;
}) {
  // oʻqituvchi formula kodini emas, oddiy yozuvni koʻradi; oʻzgartirilmagan joy asl holicha (chiroyli formula) qoladi
  const [text, setText] = useState(() => plain(q.text));
  const [answer, setAnswer] = useState(() => plain(q.answer));
  const keep = (now: string, was = "") => (now.trim() === plain(was) ? was : now.trim());
  const [options, setOptions] = useState(() => Array.from({ length: 4 }, (_, i) => plain(q.options?.[i] ?? "")));
  const [correct, setCorrect] = useState(q.correct ?? 0);
  const opts = options.map((o, i) => keep(o, q.options?.[i]));
  const ok = !!text.trim() && (test ? opts.every(Boolean) && new Set(opts.map(plain)).size === opts.length : !!answer.trim());
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={isNew ? k.addOwn : k.question} description={isNew ? undefined : k.onlyThis}
      footer={
        <>
          {!isNew && <Button variant="ghost" size="icon" aria-label={k.remove} title={k.remove} onClick={onRemove}><Trash2 className="size-4" /></Button>}
          {!isNew && q.src && <Button variant="secondary" icon={<RefreshCw className="size-4" />} onClick={onReplace}>{k.replace}</Button>}
          <Button disabled={!ok} onClick={() => onSave(test ? { ...q, text: keep(text, q.text), options: opts, correct, answer: opts[correct] } : { ...q, text: keep(text, q.text), answer: keep(answer, q.answer) })}>{t.common.save}</Button>
        </>
      }>
      <div className="space-y-4 pb-3">
        {/\$/.test(q.text) && <p className="rounded-[14px] bg-surface-2 px-4 py-3"><MathText text={keep(text, q.text)} /></p>}
        <Textarea label={k.text} value={text} onChange={(e) => setText(e.target.value)} />
        {test ? (
          <div>
            <p className="mb-2 text-sm font-semibold">{k.options}</p>
            <div className="space-y-2" role="radiogroup" aria-label={k.options}>
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <button type="button" role="radio" aria-checked={correct === i} aria-label={OPTIONS[i]} onClick={() => setCorrect(i)}
                    className={`grid size-11 shrink-0 place-items-center rounded-full font-bold ${correct === i ? "bg-success text-white" : "bg-surface-2"}`}>{OPTIONS[i]}</button>
                  <Input className="flex-1" aria-label={`${OPTIONS[i]} ${k.answer}`} value={o} onChange={(e) => setOptions((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Input label={k.answer} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        )}
        {!ok && <p className="text-sm text-muted">{test ? k.needAll : ""}</p>}
      </div>
    </Dialog>
  );
}

function Builder({ task, paper, bank }: { task?: TeacherTask; paper?: Paper; bank: PaperQuestion[] }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const { data: classes } = useClasses();
  const { data: topics } = useTopics();
  const saveTask = useTasks((s) => s.save);
  const kind = (task?.kind ?? sp.get("kind") ?? "test") as TaskKind;
  const [cid, setCid] = useState(task?.class_id ?? sp.get("class") ?? "");
  const classId = cid || classes?.[0]?.id || "";
  const cls = classes?.find((c) => c.id === classId);
  const [title, setTitle] = useState(task?.title ?? "");
  const [fmt, setFmt] = useState<Fmt>(task ? (task.format === "written" ? "written" : "test") : sp.get("format") === "written" ? "written" : "test");
  const [tps, setTps] = useState<TopicId[]>([]);
  const [level, setLevel] = useState<0 | Difficulty>(0);
  const [count, setCount] = useState(task?.question_count ?? 20);
  const [versions, setVersions] = useState(paper?.variants.length ?? 2);
  const [labels, setLabels] = useState<Labels>(paper ? { header_left: paper.header_left, header_right: paper.header_right, watermark: paper.watermark, with_key: paper.with_key } : NO_LABELS);
  const [variants, setVariants] = useState<PaperQuestion[][]>(() => paper?.variants ?? (bank.length ? toVariants(bank, 2, fmt === "test") : []));
  const [v, setV] = useState(0);
  const [edit, setEdit] = useState<{ v: number; i: number } | null>(null);
  const [savedId, setSavedId] = useState(task?.id);
  const [dirty, setDirty] = useState(!task);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);
  const saved = useTasks((s) => s.tasks.find((x) => x.id === savedId));

  // oʻqituvchining oxirgi yozuvlari (kanal, telefon, watermark) hisobida saqlanadi: boshqa qurilmada ham tayyor turadi
  useEffect(() => {
    if (paper) return;
    void api.getPaper("look").then((p) => setLabels({ header_left: p.header_left, header_right: p.header_right, watermark: p.watermark, with_key: p.with_key })).catch(() => undefined);
  }, [paper]);

  const topicNames = (topics ?? []).filter((x) => tps.includes(x.id)).map((x) => x.name);
  const name = title.trim() || topicNames.slice(0, 2).join(", ") || k.defaultTitle;
  const look: Look = useMemo(() => ({ ...labels, title: name, class_name: cls?.name ?? "" }), [labels, name, cls?.name]);
  const test = fmt === "test";
  const has = variants.length > 0 && variants[0].length > 0;
  const cur = Math.min(v, Math.max(0, variants.length - 1));

  const change = (next: PaperQuestion[][]) => {
    setVariants(next);
    setDirty(true);
  };
  const label = (p: Partial<Labels>) => {
    setLabels((x) => ({ ...x, ...p }));
    setDirty(true);
  };
  const generate = () => {
    const base = pick(tps.length ? tps : (topics ?? []).map((x) => x.id), level, count);
    if (base.length < count) toast.info(k.few(base.length));
    setV(0);
    change(toVariants(base, versions, test));
  };
  const setFormat = (f: Fmt) => {
    setFmt(f);
    if (has) change(toVariants(variants[0], variants.length, f === "test"));
  };
  const setCountOfVariants = (n: number) => {
    setVersions(n);
    if (has) change(n <= variants.length ? variants.slice(0, n) : [...variants, ...toVariants(variants[0], n - variants.length + 1, test).slice(1)]);
  };

  /** Avval saqlanadi: qogʻozdagi savollar va kalit doim bir xil boʻlishi kerak */
  const save = async (quiet = true) => {
    if (saved && !dirty) return saved;
    setBusy(true);
    try {
      const paperId = saved?.paper_id ?? newId();
      const doc: Paper = { id: paperId, variants, ...labels };
      await api.savePaper(doc);
      qc.setQueryData(["paper", paperId], doc);
      void api.savePaper({ id: "look", variants: [], ...labels }).catch(() => undefined);
      const tk = saveTask({
        id: saved?.id, kind, format: fmt, class_id: classId, title: name, problems: test ? [] : toProblems(variants[0]),
        question_count: variants[0].length, test_key: test ? letterKey(variants[0]) : {}, paper_id: paperId, sent_at: saved?.sent_at,
      });
      setSavedId(tk.id);
      setTitle(name);
      setDirty(false);
      window.history.replaceState(window.history.state, "", `/teacher/paper/${tk.id}`);
      if (!quiet) toast.success(k.saved);
      return tk;
    } catch {
      toast.error(k.failed);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const target: PaperQuestion | null = edit ? (edit.i < 0 ? { text: "", answer: "" } : variants[edit.v][edit.i]) : null;

  return (
    <Page>
      <PageHeader
        back={
          <Link to={listPath({ kind, class_id: classId })} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
            <ChevronLeft className="size-4" /> {t.tasks.toList}
          </Link>
        }
        title={k.title}
        subtitle={k.subtitle}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:items-start">
        <Card className="space-y-5 p-5 md:p-6">
          <div className="flex flex-wrap gap-2">
            {classes?.map((c) => <Chip key={c.id} active={classId === c.id} onClick={() => { setCid(c.id); setDirty(true); }}>{c.name}</Chip>)}
          </div>
          <Input label={t.tasks.titleLabel} placeholder={name} value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
          <Segmented<Fmt> label={t.tasks.formatLabel} value={fmt} onChange={setFormat} options={[{ value: "test", label: k.formats.test }, { value: "written", label: k.formats.written }]} />
          <div>
            <p className="mb-2 text-sm font-semibold">{k.topics}</p>
            <div className="flex flex-wrap gap-2">
              {topics?.map((x) => <Chip key={x.id} active={tps.includes(x.id)} onClick={() => setTps((s) => (s.includes(x.id) ? s.filter((y) => y !== x.id) : [...s, x.id]))}>{x.name}</Chip>)}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">{k.level}</p>
            <div className="flex flex-wrap gap-2">
              {k.levels.map((l, i) => <Chip key={l} active={level === i} onClick={() => setLevel(i as 0 | Difficulty)}>{l}</Chip>)}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">{k.count}</p>
            <div className="flex flex-wrap gap-2">{COUNTS.map((n) => <Chip key={n} active={count === n} onClick={() => setCount(n)}>{n}</Chip>)}</div>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">{k.versions}</p>
            <div className="flex flex-wrap gap-2">{[1, 2, 3, 4].map((n) => <Chip key={n} active={versions === n} onClick={() => setCountOfVariants(n)}>{n}</Chip>)}</div>
          </div>
          <Button block size="lg" variant={has ? "secondary" : "fire"} icon={has ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />} onClick={generate} disabled={!topics}>{has ? k.regenerate : k.generate}</Button>
          <div className="space-y-3 border-t border-border pt-5">
            <p className="font-display text-lg font-semibold">{k.header}</p>
            <Input label={k.left} placeholder={k.leftPh} maxLength={45} value={labels.header_left} onChange={(e) => label({ header_left: e.target.value })} />
            <Input label={k.right} placeholder={k.rightPh} maxLength={30} value={labels.header_right} onChange={(e) => label({ header_right: e.target.value })} />
            <Input label={k.watermark} placeholder={k.watermarkPh} maxLength={30} value={labels.watermark} onChange={(e) => label({ watermark: e.target.value })} />
            <Switch checked={labels.with_key} onChange={(x) => label({ with_key: x })} label={k.withKey} />
          </div>
        </Card>

        {has && (
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {variants.length > 1 && variants.map((_, i) => <Chip key={i} active={cur === i} onClick={() => setV(i)}>{k.variant(i + 1)}</Chip>)}
              <Button className="ml-auto" size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEdit({ v: cur, i: -1 })}>{k.addOwn}</Button>
            </div>
            <p className="mb-3 text-sm text-muted">{k.preview}</p>
            <PaperPreview look={look} variants={variants} v={cur} onPick={(a, i) => setEdit({ v: a, i })} />
            <div className="sticky bottom-20 z-20 mt-4 flex flex-wrap gap-2 rounded-[20px] border border-border bg-surface/95 p-3 shadow-soft-lg backdrop-blur-xl lg:bottom-4">
              <Button variant="fire" className="flex-1" icon={<Printer className="size-4" />} loading={busy} disabled={!classId} onClick={() => void save().then((x) => x && setPrinting(true))}>{k.print}</Button>
              <Button variant="soft" className="flex-1" icon={<Send className="size-4" />} disabled={busy || !classId} onClick={() => void save().then((x) => x && setSending(true))}>{k.sendAll}</Button>
              {saved && !dirty ? (
                <Button variant="secondary" className="flex-1" icon={<ClipboardCheck className="size-4" />} onClick={() => nav(checkPath(saved))}>{k.check}</Button>
              ) : (
                <Button variant="secondary" className="flex-1" icon={<Save className="size-4" />} disabled={busy || !classId} onClick={() => void save(false)}>{k.save}</Button>
              )}
            </div>
            <p className="mt-2 text-center text-xs text-muted">{k.printHint}</p>
          </div>
        )}
      </div>

      {edit && target && (
        <QuestionDialog
          key={`${edit.v}-${edit.i}`} q={target} test={test} isNew={edit.i < 0} onClose={() => setEdit(null)}
          onSave={(q) => {
            if (edit.i < 0) {
              const added = toVariants([q], variants.length, test);
              change(variants.map((qs, a) => [...qs, added[a][0]]));
            } else change(variants.map((qs, a) => (a === edit.v ? qs.map((x, i) => (i === edit.i ? q : x)) : qs)));
            setEdit(null);
          }}
          onReplace={() => {
            // shu mavzudan boshqa savol: hamma variantda almashadi, daraja saqlanadi
            const src = target.src!;
            const next = pick([src.topic], level, 1, variants.flat().map((x) => x.text));
            const fresh = next.length ? toVariants(next, variants.length, test) : null;
            if (fresh) change(variants.map((qs, a) => qs.map((x, i) => (i === edit.i ? fresh[a][0] : x))));
            setEdit(null);
          }}
          onRemove={() => {
            change(variants.map((qs) => qs.filter((_, i) => i !== edit.i)));
            setEdit(null);
          }}
        />
      )}
      {printing && <PaperPrint look={look} variants={variants} onDone={() => setPrinting(false)} />}
      {saved && <SendDialog task={saved} open={sending} onOpenChange={setSending} />}
    </Page>
  );
}

/** /teacher/paper/new?kind&class&format&q=id,id · /teacher/paper/:id (vazifa ID) */
export default function PaperPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const task = useTasks((s) => (id ? s.tasks.find((x) => x.id === id) : undefined));
  const pid = task?.paper_id;
  const ids = (sp.get("q") ?? "").split(",").filter(Boolean);
  const paper = useQuery({ queryKey: ["paper", pid], queryFn: () => api.getPaper(pid!), enabled: !!pid });
  const bank = useQuery({ queryKey: ["paperBank", ids.join()], queryFn: async () => (await api.getQuestions({})).filter((q) => ids.includes(q.id)).map(fromBank), enabled: !id && ids.length > 0 });
  if (id && !task) return <Page><PageHeader title={k.title} /><p className="text-muted">{t.common.notFoundBody}</p></Page>;
  if (paper.isError) return <ErrorState onRetry={() => void paper.refetch()} />;
  if ((pid && !paper.data) || (!id && ids.length > 0 && !bank.data)) return <SkeletonPage />;
  return <Builder key={id ?? "new"} task={task} paper={paper.data} bank={bank.data ?? []} />;
}
