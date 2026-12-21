import { useCallback, useEffect, useState } from "react";
import { FlaskConical, KeyRound, LogOut, Plus, Save, ScanLine } from "lucide-react";
import { Logo } from "@/design/Logo";
import { Uchqun } from "@/design/Uchqun";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Card, CardHeader } from "@/design/ui/Card";
import { Input } from "@/design/ui/Field";
import { Skeleton } from "@/design/ui/Skeleton";
import { Slider } from "@/design/ui/Slider";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { LabError, labOmr, type OmrLabel, type OmrRealPage } from "@/data/api/labOmr";
import { t } from "@/i18n";
import { CameraCapture } from "./CameraCapture";
import { TestSheet } from "./TestSheet";
import { WrittenWork } from "./WrittenWork";
import { Segmented } from "@/design/ui/Tabs";
import { overlap, PageChooser } from "./PageChooser";
import { useLab, type LabRead } from "./labStore";
import { ResultOverlay, ResultTable } from "./ResultView";
import { pct, readStats, sessionStats } from "./stats";

const u = t.lab;

function errorText(e: unknown) {
  if (e instanceof LabError) {
    if (e.status === 0) return u.network;
    if (e.status === 401) return u.wrongPassword;
    if (e.status === 429) return u.locked;
    if (e.status === 503) return u.disabled;
    return e.message;
  }
  return u.readFailed;
}

/* ------------------------------------------------------------------ parol */

function Gate() {
  const setPassword = useLab((s) => s.setPassword);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probing, setProbing] = useState(true);

  // Serverda parol oʻrnatilmagan boʻlsa, lab ochiq: parol soʻramasdan kiramiz
  useEffect(() => {
    let alive = true;
    labOmr
      .ping("")
      .then(() => alive && setPassword(""))
      .catch(() => alive && setProbing(false));
    return () => {
      alive = false;
    };
  }, [setPassword]);

  if (probing) return <div className="min-h-dvh" aria-busy />;

  const submit = async () => {
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      await labOmr.ping(value);
      setPassword(value);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center text-center">
        <Uchqun mood="thinking" size={96} />
        <h1 className="mt-4 font-display text-2xl font-bold">{u.gateTitle}</h1>
        <p className="mt-2 text-sm text-muted">{u.gateBody}</p>
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input
          label={u.password}
          type="password"
          autoComplete="current-password"
          icon={<KeyRound className="size-4" />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        {error && <p role="alert" className="text-sm font-medium text-ember-ink">{error}</p>}
        <Button type="submit" variant="fire" size="lg" block loading={busy} disabled={!value}>
          {u.enter}
        </Button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- statistika */

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "success" | "gold" | "ember" }) {
  return (
    <div className="rounded-[16px] bg-surface-2 p-3.5">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 font-display text-2xl font-bold tnum", tone === "success" && "text-success-ink", tone === "gold" && "text-gold-ink", tone === "ember" && "text-ember-ink")}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted tnum">{sub}</p>}
    </div>
  );
}

const accTone = (v: number | null) => (v === null ? undefined : v >= 90 ? "success" : v >= 70 ? "gold" : "ember");

/* ------------------------------------------------------------------ sahifa */

export default function OmrLabPage() {
  const password = useLab((s) => s.password);
  const setPassword = useLab((s) => s.setPassword);
  const reads = useLab((s) => s.reads);
  const activeId = useLab((s) => s.activeId);
  const setActive = useLab((s) => s.setActive);
  const addRead = useLab((s) => s.addRead);
  const markSaved = useLab((s) => s.markSaved);
  const threshold = useLab((s) => s.threshold);
  const setThreshold = useLab((s) => s.setThreshold);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ blob: Blob; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [choose, setChoose] = useState<{ candidates: OmrRealPage[]; nextPage: number; labels: OmrLabel[] } | null>(null);
  const [mode, setMode] = useState<"test" | "homework" | "written">("test");
  const unauthorized = useCallback(() => {
    setPassword(null);
    toast.error(u.wrongPassword);
  }, [setPassword]);

  useEffect(() => {
    document.title = `${u.title} — SmartCheck`;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  if (password === null) return <Gate />;

  const active = reads.find((r) => r.id === activeId) ?? null;
  const th = threshold / 100;

  const send = async (blob: Blob) => {
    setBusy(true);
    setFailed(null);
    try {
      const result = await labOmr.read(password, blob);
      addRead({
        id: result.read_id,
        imageUrl: URL.createObjectURL(blob),
        result,
        truths: {},
        problems: {},
        extras: [],
        realFile: null,
        saved: false,
        at: Date.now(),
      });
    } catch (e) {
      if (e instanceof LabError && e.status === 401) {
        setPassword(null);
        toast.error(u.wrongPassword);
        return;
      }
      setFailed({ blob, message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  /** Saqlash: 1) belgi kesmalari (qayta oʻqitish uchun), 2) asl surat va javoblar eval toʻplamiga */
  const save = async () => {
    if (!active) return;
    const labels = labelsOf(active);
    if (typeof labels === "string") return toast.error(labels);
    if (!labels.length) return toast.info(u.saveNothing);
    if (active.realFile) return void commit(active, null, labels);
    setSaving(true);
    try {
      const { pages } = await labOmr.realList(password);
      const misols = labels.map((l) => l.misol);
      const candidates = pages
        .map((p) => ({ p, score: overlap(misols, p) }))
        .filter((x) => x.score >= 0.5)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.p);
      const nextPage = Math.max(0, ...pages.map((p) => p.page)) + 1;
      if (candidates.length) setChoose({ candidates, nextPage, labels });
      else await commit(active, null, labels);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const commit = async (read: LabRead, page: number | null, labels: OmrLabel[]) => {
    setChoose(null);
    setSaving(true);
    try {
      const items = read.result.items
        .map((it, i) => {
          const answer = read.truths[i]?.trim().replace(/[−–—]/g, "-");
          const problem = (read.problems[i] ?? it.problem).trim();
          return { index: i, ...(answer ? { answer } : {}), ...(read.problems[i] !== undefined ? { problem } : {}) };
        })
        .filter((x) => x.answer !== undefined || x.problem !== undefined);
      // belgi kesmalari — xato boʻlsa ham asosiy saqlash davom etadi
      const samples = items.length ? await labOmr.saveSamples(password, read.id, items).catch(() => null) : null;
      const wasSaved = read.realFile;
      const res = await labOmr.saveReal(password, read.id, page, labels);
      markSaved(read.id, res.file);
      toast.success(wasSaved ? u.realUpdated(res.file, res.added, res.updated) : u.realSaved(res.file, res.added, res.updated), {
        body: samples ? u.saveDone(samples.saved_chars, samples.saved_fields) : undefined,
      });
    } catch (e) {
      toast.error(e instanceof LabError && e.status === 404 ? u.expired : errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const one = active ? readStats(active, th) : null;
  const all = sessionStats(reads, th);
  const oneAcc = one ? pct(one.correct, one.checked) : null;
  const allAcc = pct(all.correct, all.checked);
  const aboveAcc = pct(all.aboveCorrect, all.aboveChecked);

  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Logo to="/lab/omr" responsive />
          <Badge tone="violet" icon={<FlaskConical className="size-3.5" />}>{u.badge}</Badge>
          <div className="ml-auto flex items-center gap-2">
            {active && mode === "homework" && (
              <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setActive(null)}>
                <span className="hidden sm:inline">{u.newPhoto}</span>
              </Button>
            )}
            {password !== "" && (
              <Button size="sm" variant="ghost" aria-label={u.logout} icon={<LogOut className="size-4" />} onClick={() => setPassword(null)}>
                <span className="hidden sm:inline">{u.logout}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 p-4 pb-16 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold md:text-3xl">{mode === "test" ? u.live.title : mode === "written" ? u.written.title : u.title}</h1>
            <p className="mt-1 text-sm text-muted">{mode === "test" ? u.live.subtitle : mode === "written" ? u.written.subtitle : u.subtitle}</p>
          </div>
          <Segmented
            label={u.title}
            value={mode}
            onChange={setMode}
            options={[{ value: "test", label: u.modeTest }, { value: "written", label: u.modeWritten }, { value: "homework", label: u.modeHomework }]}
          />
        </div>

        {mode === "test" ? (
          <TestSheet password={password} onUnauthorized={unauthorized} />
        ) : mode === "written" ? (
          <WrittenWork password={password} onUnauthorized={unauthorized} />
        ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* chap: kamera yoki natija */}
          <div className="space-y-5">
            {!active && (
              <Card className="p-4 md:p-6">
                {busy ? (
                  <div className="mx-auto max-w-md space-y-3" aria-busy>
                    <Skeleton className="aspect-[3/4] w-full rounded-[22px]" />
                    <p className="flex items-center justify-center gap-2 text-sm font-medium text-muted"><ScanLine className="size-4 animate-pulse" />{u.reading}</p>
                  </div>
                ) : failed ? (
                  <div className="mx-auto max-w-md space-y-4 py-8 text-center">
                    <div className="flex justify-center"><Uchqun mood="sleepy" size={88} /></div>
                    <p className="font-semibold">{u.readFailed}</p>
                    <p className="text-sm text-muted">{failed.message}</p>
                    <div className="flex justify-center gap-2">
                      <Button onClick={() => void send(failed.blob)}>{u.tryAgain}</Button>
                      <Button variant="secondary" onClick={() => setFailed(null)}>{u.newPhoto}</Button>
                    </div>
                  </div>
                ) : (
                  <CameraCapture onImage={(b) => void send(b)} busy={busy} />
                )}
              </Card>
            )}

            {active && (
              <>
                <Card className="p-4 md:p-5">
                  <ResultOverlay read={active} threshold={th} />
                </Card>
                <Card className="p-4 md:p-5">
                  <CardHeader
                    title={`${active.result.items.length} ta misol`}
                    subtitle={oneAcc === null ? u.fillTruth : `${u.accuracy}: ${oneAcc}% · ${u.accuracyOf(one!.correct, one!.checked)}`}
                    action={
                      <Button size="sm" variant={active.saved ? "success" : "fire"} icon={<Save className="size-4" />} loading={saving} onClick={() => void save()}>
                        {active.saved ? u.saved : u.save}
                      </Button>
                    }
                    className="mb-4"
                  />
                  {active.result.items.length ? (
                    <ResultTable read={active} threshold={th} />
                  ) : (
                    <p className="rounded-[14px] bg-gold-soft p-4 text-sm text-gold-ink">{u.nothingFound}</p>
                  )}
                </Card>
              </>
            )}
          </div>

          {/* oʻng: chegara va sessiya */}
          <aside className="space-y-5">
            <Card className="p-4 md:p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-[15px] font-semibold">{u.threshold}</h2>
                <span className="font-display text-lg font-bold tnum">{u.thresholdLabel(threshold)}</span>
              </div>
              <Slider value={threshold} onChange={setThreshold} min={0} max={100} step={5} label={u.threshold} />
              <div className="mt-2 grid grid-cols-2 gap-2.5">
                <Stat label={u.above} value={`${pct(all.above, all.answers) ?? 0}%`} sub={u.aboveOf(all.above, all.answers)} />
                <Stat label={u.aboveAcc} value={aboveAcc === null ? "—" : `${aboveAcc}%`} sub={all.aboveChecked ? u.accuracyOf(all.aboveCorrect, all.aboveChecked) : undefined} tone={accTone(aboveAcc)} />
              </div>
              <p className="mt-3 text-xs text-muted">
                {u.below}: <b className="tnum">{all.answers - all.above}</b>
              </p>
            </Card>

            <Card className="p-4 md:p-5">
              <h2 className="mb-3 font-display text-[15px] font-semibold">{u.session}</h2>
              <div className="grid grid-cols-3 gap-2.5">
                <Stat label={u.images} value={String(reads.length)} />
                <Stat label={u.checked} value={String(all.checked)} />
                <Stat label={u.sessionAcc} value={allAcc === null ? "—" : `${allAcc}%`} tone={accTone(allAcc)} />
              </div>
              {reads.length > 0 && (
                <>
                  <p className="mb-2 mt-4 text-xs font-semibold text-muted">{u.history}</p>
                  <ul className="grid grid-cols-4 gap-2">
                    {reads.map((r, i) => {
                      const s = readStats(r, th);
                      const a = pct(s.correct, s.checked);
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => setActive(r.id)}
                            aria-label={`${u.images} ${reads.length - i}${a === null ? "" : `, ${a}%`}`}
                            aria-current={r.id === activeId || undefined}
                            className={cn("relative block aspect-[3/4] w-full overflow-hidden rounded-[10px] border-2", r.id === activeId ? "border-primary" : "border-transparent")}
                          >
                            <img src={r.imageUrl} alt="" className="size-full object-cover" />
                            {a !== null && (
                              <span className="absolute inset-x-1 bottom-1 rounded-full bg-black/60 text-center text-[10px] font-bold text-white tnum">{a}%</span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </Card>
          </aside>
        </div>
        )}
      </main>
      <PageChooser
        open={choose !== null}
        password={password}
        candidates={choose?.candidates ?? []}
        nextPage={choose?.nextPage ?? 1}
        onPick={(page) => active && choose && void commit(active, page, choose.labels)}
        onClose={() => setChoose(null)}
      />
    </div>
  );
}

const NUM = /^-?\d{1,6}$/;
const clean = (v: string) => v.trim().replace(/\s+/g, "").replace(/[−–—]/g, "-");

/** Eval uchun javoblar: (misol, javob). Toʻgʻri javobi kiritilgan misollar va qoʻlda qoʻshilganlar.
 *  Xato boʻlsa — matn qaytadi. */
function labelsOf(read: LabRead): OmrLabel[] | string {
  const out: OmrLabel[] = [];
  read.result.items.forEach((it, i) => {
    const javob = clean(read.truths[i] ?? "");
    if (!javob) return;
    out.push({ misol: clean(read.problems[i] ?? it.problem), javob });
  });
  read.extras.forEach((r) => {
    const misol = clean(r.misol);
    const javob = clean(r.javob);
    if (misol || javob) out.push({ misol, javob });
  });
  for (const l of out) {
    if (!NUM.test(l.misol)) return u.badNumber(`${u.colProblem} “${l.misol}”`);
    if (!NUM.test(l.javob)) return u.badNumber(`${u.problemN(l.misol)}`);
  }
  const seen = new Set<string>();
  for (const l of out) {
    if (seen.has(l.misol)) return u.duplicate(l.misol);
    seen.add(l.misol);
  }
  return out;
}
