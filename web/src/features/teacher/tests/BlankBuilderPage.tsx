import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Printer, Save } from "lucide-react";
import { api } from "@/data/api";
import { qk, useClasses, useOmrTest } from "@/data/hooks";
import type { OmrTest, OmrTestInput, Subject } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Input, Select } from "@/design/ui/Field";
import { Slider } from "@/design/ui/Slider";
import { Segmented } from "@/design/ui/Tabs";
import { Skeleton } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { PageSvg } from "@/features/omr-sheet/BlankSvg";
import { keyFilled, makeBlanks, normalizeKey, optionLetters } from "@/features/omr-sheet/blanks";
import { ROMAN } from "@/features/omr-sheet/drawing";
import { OPTION_LETTERS, Q_MAX, Q_MIN } from "@/features/omr-sheet/layout";
import { checkPrint, type Paper, type PerSheet } from "@/features/omr-sheet/page";
import { PageHeader } from "../shared/bits";
import { t } from "@/i18n";

const s = t.sheets;
const SUBJECTS: Subject[] = ["Matematika", "Fizika", "Ona tili"];
const PER: PerSheet[] = [1, 2, 4];
const SIZE_NAME: Record<Paper, Record<PerSheet, string>> = { A4: { 1: "A4", 2: "A5", 4: "A6" }, A5: { 1: "A5", 2: "A6", 4: "A7" } };

type Form = OmrTestInput;

function defaults(classId: string): Form {
  return {
    title: "",
    class_id: classId,
    subject: "Matematika",
    questions: 20,
    options: 4,
    variants: 1,
    keys: [""],
    id_mode: "named",
    paper: "A4",
    per_sheet: 1,
    shared_copies: 30,
  };
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-border py-5 first:border-t-0 first:pt-0" aria-labelledby={`sec-${n}`}>
      <div className="mb-3 flex items-baseline gap-2.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-bold text-muted">{n}</span>
        <div>
          <h2 id={`sec-${n}`} className="font-display text-base font-bold">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
        </div>
      </div>
      <div className="pl-0 sm:pl-[34px]">{children}</div>
    </section>
  );
}

function KeyEditor({ value, onChange, q, o }: { value: string; onChange: (v: string) => void; q: number; o: number }) {
  const key = normalizeKey(value, q, o);
  const letters = OPTION_LETTERS.slice(0, o);
  const set = (i: number, ch: string) => onChange(key.slice(0, i) + (key[i] === ch ? "-" : ch) + key.slice(i + 1));
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label={s.keyQuick}
            value={key.replace(/-+$/, "")}
            placeholder={s.keyQuickPh(Array.from({ length: Math.min(q, 10) }, (_, i) => letters[(i * 7 + 3) % o]).join(""))}
            onChange={(e) => onChange(normalizeKey(e.target.value.replace(/[^A-Ea-e-]/g, "").toUpperCase(), q, o))}
            autoCapitalize="characters"
            spellCheck={false}
            style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: "0.18em" }}
          />
        </div>
        <Button variant="ghost" size="sm" onClick={() => onChange("")}>{s.keyClear}</Button>
      </div>
      <div className="mt-2 text-sm text-muted" aria-live="polite">{s.keyProgress(keyFilled(key), q)}</div>
      <div className="mt-3 gap-x-6 sm:columns-2">
        {Array.from({ length: q }, (_, i) => (
          <div key={i} className="mb-1 flex break-inside-avoid items-center gap-2" role="radiogroup" aria-label={`${i + 1}`}>
            <span className="w-7 text-right text-sm font-bold tabular-nums">{i + 1}</span>
            {letters.map((ch) => (
              <button
                key={ch}
                type="button"
                role="radio"
                aria-checked={key[i] === ch}
                aria-label={`${i + 1}-savol: ${ch}`}
                onClick={() => set(i, ch)}
                className={cn(
                  "grid size-9 place-items-center rounded-full border text-sm font-semibold transition-colors",
                  key[i] === ch ? "border-transparent bg-text text-bg" : "border-border text-muted hover:border-text hover:text-text",
                )}
              >
                {ch}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Son maydoni: yozayotganda cheklamaydi, chiqqanda (yoki Enter) chegaraga keltiradi */
function NumberField({ value, onChange, min, max, label, className, showLabel }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string; className?: string; showLabel?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Math.max(min, Math.min(max, Math.round(Number(text)) || min));
    setText(String(n));
    if (n !== value) onChange(n);
  };
  return (
    <Input
      label={showLabel ? label : undefined}
      aria-label={showLabel ? undefined : label}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className={className}
    />
  );
}

function Builder({ initial }: { initial: OmrTest | null }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: classes } = useClasses();
  const [form, setForm] = useState<Form>(() => (initial ? { ...initial } : defaults(params.get("class") ?? "")));
  const [variantTab, setVariantTab] = useState(0);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<"save" | "pdf" | "print" | null>(null);
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const { data: students = [] } = useQuery({ queryKey: ["classStudents", form.class_id], queryFn: () => api.getClassStudents(form.class_id), enabled: !!form.class_id });
  useEffect(() => {
    if (!form.class_id && classes?.length) set({ class_id: classes[0].id });
  });
  const cls = classes?.find((c) => c.id === form.class_id);
  const idFlag = form.id_mode === "shared" ? 1 : 0;

  // ismli blank tanlangan, lekin sinfda o'quvchi yo'q
  useEffect(() => {
    if (form.id_mode === "named" && classes && students.length === 0 && cls && cls.student_count === 0) set({ id_mode: "shared" });
  }, [form.id_mode, students.length, cls, classes]);

  const checks = useMemo(() => {
    const out: Record<string, ReturnType<typeof checkPrint>> = {};
    for (const p of ["A4", "A5"] as Paper[]) for (const n of PER) out[`${p}${n}`] = checkPrint(p, n, form.questions, form.options, idFlag);
    return out;
  }, [form.questions, form.options, idFlag]);
  const current = checks[`${form.paper}${form.per_sheet}`];

  // tanlangan chop etish usuli endi mumkin bo'lmasa, mos keladigan birinchisiga o'tamiz
  useEffect(() => {
    if (current.ok) return;
    const alt = PER.find((n) => checks[`${form.paper}${n}`].ok) ?? 1;
    setForm((f) => ({ ...f, paper: checks[`${f.paper}${alt}`].ok ? f.paper : "A4", per_sheet: checks[`${f.paper}${alt}`].ok ? alt : 1 }));
  }, [current.ok, checks, form.paper]);

  const blanks = useMemo(
    () =>
      makeBlanks(
        { id: form.id ?? "YANGI0", title: form.title || s.namePh.replace("Masalan: ", ""), class_name: cls?.name ?? "", subject: form.subject, questions: form.questions, options: form.options, variants: form.variants, id_mode: form.id_mode, shared_copies: form.shared_copies },
        students,
      ),
    [form, cls?.name, students],
  );
  const pages = Math.max(1, Math.ceil(blanks.length / form.per_sheet));
  const pageIdx = Math.min(page, pages - 1);
  const pageBlanks = blanks.slice(pageIdx * form.per_sheet, (pageIdx + 1) * form.per_sheet);

  const save = async (): Promise<OmrTest | null> => {
    if (!form.title.trim()) {
      toast.error(s.nameRequired);
      document.getElementById("omr-title")?.focus();
      return null;
    }
    const keys = Array.from({ length: form.variants }, (_, i) => normalizeKey(form.keys[i], form.questions, form.options));
    const saved = await api.saveOmrTest({ ...form, title: form.title.trim(), keys });
    setForm({ ...saved });
    qc.setQueryData(qk.omrTest(saved.id), saved);
    void qc.invalidateQueries({ queryKey: qk.omrTests });
    return saved;
  };

  const run = async (what: "save" | "pdf" | "print") => {
    setBusy(what);
    let savedId: string | null = null;
    try {
      const saved = await save();
      if (!saved) return;
      savedId = saved.id;
      if (what === "save") {
        toast.success(s.saved);
        return;
      }
      const list = makeBlanks({ ...saved, class_name: saved.class_name }, students);
      const { blanksPdf, downloadBytes, printBytes } = await import("@/features/omr-sheet/pdf");
      const bytes = await blanksPdf(list, saved.paper, saved.per_sheet, saved.title);
      if (what === "pdf") {
        downloadBytes(bytes, `SmartCheck-${saved.class_name}-${saved.title}.pdf`.replace(/[\\/:*?"<>|]+/g, "-"));
        toast.success(s.pdfReady);
      } else printBytes(bytes);
    } finally {
      setBusy(null);
      // yangi test: PDF tayyor bo'lgach uning manziliga o'tamiz (oldinroq o'tilsa sahifa qayta yuklanadi)
      if (!initial && savedId) nav(`/teacher/tests/${savedId}`, { replace: true });
    }
  };

  const letters = optionLetters(form.options);
  const printDisabled = !current.ok;

  return (
    <Page>
      <PageHeader
        back={
          <Link to="/teacher/check/test" className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
            <ChevronLeft className="size-4" /> {s.back}
          </Link>
        }
        title={initial ? initial.title : s.newTitle}
        subtitle={s.printTip}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,440px)]">
        <Card className="p-5 md:p-6">
          <Section n={1} title={s.s1}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input id="omr-title" label={s.name} placeholder={s.namePh} value={form.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} />
              </div>
              <Select label={s.cls} value={form.class_id} onChange={(e) => set({ class_id: e.target.value })} options={(classes ?? []).map((c) => ({ value: c.id, label: c.name }))} />
              <Select label={s.subject} value={form.subject} onChange={(e) => set({ subject: e.target.value as Subject })} options={SUBJECTS.map((x) => ({ value: x, label: x }))} />
            </div>
          </Section>

          <Section n={2} title={s.s2} hint={s.questionsHint}>
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <Slider label={s.s2} min={Q_MIN} max={Q_MAX} value={form.questions} onChange={(v) => set({ questions: v })} />
              </div>
              <NumberField label={s.s2} min={Q_MIN} max={Q_MAX} value={form.questions} onChange={(v) => set({ questions: v })} className="w-20 text-center tabular-nums" />
            </div>
          </Section>

          <Section n={3} title={s.s3} hint={s.optionsHint(letters)}>
            <Segmented
              label={s.s3}
              value={String(form.options)}
              onChange={(v) => set({ options: Number(v) })}
              options={[2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} · ${optionLetters(n)}` }))}
            />
          </Section>

          <Section n={4} title={s.s4} hint={s.s4Hint}>
            <Segmented
              label={s.s4}
              value={String(form.variants)}
              onChange={(v) => {
                set({ variants: Number(v) });
                setVariantTab((x) => Math.min(x, Number(v) - 1));
              }}
              options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 1 ? s.variantOne : `I–${ROMAN[n]}` }))}
            />
          </Section>

          <Section n={5} title={s.s5} hint={s.s5Hint}>
            {form.variants > 1 && (
              <Segmented
                className="mb-4"
                label={s.s5}
                value={String(variantTab)}
                onChange={(v) => setVariantTab(Number(v))}
                options={Array.from({ length: form.variants }, (_, i) => ({ value: String(i), label: s.variantTab(ROMAN[i + 1]) }))}
              />
            )}
            <KeyEditor
              key={variantTab}
              q={form.questions}
              o={form.options}
              value={form.keys[variantTab] ?? ""}
              onChange={(v) => setForm((f) => {
                const keys = [...f.keys];
                keys[variantTab] = v;
                return { ...f, keys };
              })}
            />
          </Section>

          <Section n={6} title={s.s6}>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["named", "shared"] as const).map((m) => {
                const disabled = m === "named" && students.length === 0;
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    aria-pressed={form.id_mode === m}
                    onClick={() => set({ id_mode: m })}
                    className={cn(
                      "rounded-[14px] border p-4 text-left transition-colors",
                      form.id_mode === m ? "border-text bg-surface-2" : "border-border hover:bg-surface-2/60",
                      disabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {m === "named" ? s.named : s.shared}
                      {m === "named" && <Badge size="sm" tone="success">{s.recommended}</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-muted">{disabled ? s.noStudents : m === "named" ? s.namedHint : s.sharedHint}</p>
                  </button>
                );
              })}
            </div>
            {form.id_mode === "shared" && (
              <div className="mt-3 max-w-[200px]">
                <NumberField showLabel label={s.copies} min={1} max={200} value={form.shared_copies} onChange={(v) => set({ shared_copies: v })} />
              </div>
            )}
          </Section>

          <Section n={7} title={s.s7}>
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-sm font-semibold">{s.paper}</div>
                <Segmented
                  label={s.paper}
                  value={form.paper}
                  onChange={(v) => set({ paper: v })}
                  options={(["A4", "A5"] as Paper[]).map((p) => ({ value: p, label: p, disabled: !PER.some((n) => checks[`${p}${n}`].ok) }))}
                />
              </div>
              <div>
                <div className="mb-1.5 text-sm font-semibold">{s.perSheet}</div>
                <Segmented
                  label={s.perSheet}
                  value={String(form.per_sheet)}
                  onChange={(v) => set({ per_sheet: Number(v) as PerSheet })}
                  options={PER.map((n) => ({ value: String(n), label: s.perSheetN(n), disabled: !checks[`${form.paper}${n}`].ok }))}
                />
              </div>
              <ul className="space-y-1 text-sm">
                {PER.map((n) => {
                  const c = checks[`${form.paper}${n}`];
                  const mm = c.diameterMm.toFixed(1).replace(".", ",");
                  return (
                    <li key={n} className={cn("flex gap-2", c.ok ? "text-muted" : "text-ember-ink")}>
                      <span className="w-20 shrink-0 font-semibold">{s.perSheetN(n)}</span>
                      <span>
                        {s.blankSize(SIZE_NAME[form.paper][n])} ·{" "}
                        {c.ok ? s.bubbleSize(mm) : c.reason === "too_many" ? s.tooMany(c.limit) : s.tooSmall(mm)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Section>
        </Card>

        <div className="lg:sticky lg:top-6">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">{s.preview}</h2>
              <span className="text-sm text-muted">{s.summary(blanks.length, pages)}</span>
            </div>
            <div className="overflow-hidden rounded-[10px] border border-border bg-surface-2 p-3">
              <PageSvg
                blanks={pageBlanks}
                paper={form.paper}
                per={form.per_sheet}
                label={`${s.preview}: ${s.previewPage(pageIdx + 1, pages)}`}
                className="mx-auto block max-h-[70vh] w-full shadow-soft-sm"
              />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <Button variant="ghost" size="icon" aria-label={s.prevPage} disabled={pageIdx === 0} onClick={() => setPage(pageIdx - 1)}>
                <ChevronLeft className="size-5" />
              </Button>
              <span className="text-sm font-semibold tabular-nums">{s.previewPage(pageIdx + 1, pages)}</span>
              <Button variant="ghost" size="icon" aria-label={s.nextPage} disabled={pageIdx >= pages - 1} onClick={() => setPage(pageIdx + 1)}>
                <ChevronRight className="size-5" />
              </Button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button variant="fire" icon={<Download className="size-4" />} loading={busy === "pdf"} disabled={printDisabled || !!busy} onClick={() => run("pdf")}>
                {s.pdf}
              </Button>
              <Button variant="secondary" icon={<Printer className="size-4" />} loading={busy === "print"} disabled={printDisabled || !!busy} onClick={() => run("print")}>
                {s.print}
              </Button>
              <Button variant="ghost" className="sm:col-span-2" icon={<Save className="size-4" />} loading={busy === "save"} disabled={!!busy} onClick={() => run("save")}>
                {s.save}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </Page>
  );
}

export default function BlankBuilderPage() {
  const { id } = useParams();
  const { data, isLoading, isError, refetch } = useOmrTest(id);
  if (!id) return <Builder initial={null} />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-[70vh] rounded-[var(--radius-card)]" />;
  return <Builder key={data.id} initial={data} />;
}
