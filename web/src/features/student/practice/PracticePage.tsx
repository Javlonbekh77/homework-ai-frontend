import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, Dices, GraduationCap, Target, Timer, Volume2, VolumeX, X } from "lucide-react";
import { api } from "@/data/api";
import { useUi } from "@/app/store";
import type { PracticeQuestion } from "@/data/types";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Dialog } from "@/design/ui/Dialog";
import { ProgressBar } from "@/design/ui/Progress";
import { Skeleton } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { celebrate } from "@/design/confetti";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const p = t.student.practice;
type Mode = "mistakes" | "random" | "exam";
const MODES: { id: Mode; icon: typeof Target; tone: string }[] = [
  { id: "mistakes", icon: Target, tone: "bg-ember-soft text-ember-ink" },
  { id: "random", icon: Dices, tone: "bg-info-soft text-info-ink" },
  { id: "exam", icon: GraduationCap, tone: "bg-violet-soft text-violet" },
];

const COUNTS: Record<Mode, number> = { mistakes: 5, random: 6, exam: 20 };

/** Qisqa signal: WebAudio, fayl yuklamasdan */
function beep(ok: boolean) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const notes = ok ? [660, 880] : [220, 180];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = ok ? "triangle" : "sawtooth";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.11 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.11 + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.11);
      o.stop(ctx.currentTime + i * 0.11 + 0.18);
    });
    window.setTimeout(() => void ctx.close(), 600);
  } catch {
    /* ovoz ixtiyoriy */
  }
}

/** Variantlarni savol id boʻyicha barqaror aralashtiradi */
function shuffled(q: PracticeQuestion): PracticeQuestion {
  if (!q.options) return q;
  let h = [...q.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const o = [...q.options];
  for (let i = o.length - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) >>> 0;
    const j = h % (i + 1);
    [o[i], o[j]] = [o[j], o[i]];
  }
  return { ...q, options: o };
}

function Quiz({ mode, questions: raw, onExit }: { mode: Mode; questions: PracticeQuestion[]; onExit: () => void }) {
  const nav = useNavigate();
  const questions = useMemo(() => raw.map(shuffled), [raw]);
  const { sound, setSound } = useUi();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState(0);
  const [, setCombo] = useState(0);
  const [done, setDone] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const start = useRef(Date.now());
  const q = questions[i];
  const ok = picked === q?.answer;

  useEffect(() => {
    if (done) return;
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - start.current) / 1000)), 1000);
    return () => clearInterval(id);
  }, [done]);

  const check = () => {
    if (!picked) return;
    setChecked(true);
    if (sound) beep(ok);
    if (ok) {
      setRight((n) => n + 1);
      setCombo((c) => {
        const n = c + 1;
        if (n >= 3 && n % 3 === 0) toast.xp(p.combo(n));
        return n;
      });
    } else setCombo(0);
  };

  const next = () => {
    if (i + 1 >= questions.length) {
      setDone(true);
      celebrate(right >= questions.length * 0.8 ? "big" : "small");
      return;
    }
    setI(i + 1);
    setPicked(null);
    setChecked(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done || !q?.options) return;
      const n = Number(e.key);
      if (!checked && n >= 1 && n <= q.options.length) setPicked(q.options[n - 1]);
      if (e.key === "Enter") (checked ? next : check)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  if (done) {
    const acc = Math.round((right / questions.length) * 100);
    const xp = right * 2 + (acc === 100 ? 10 : 0);
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-8 text-center">
        <Uchqun mood="victory" size={140} />
        <h2 className="mt-4 font-display text-3xl font-bold">{p.finished}</h2>
        <div className="mt-6 grid w-full max-w-md grid-cols-3 gap-3">
          {[
            { l: p.accuracy, v: `${acc}%`, c: "text-success-ink" },
            { l: p.xp, v: `+${xp}`, c: "text-primary-ink" },
            { l: p.time, v: mmss, c: "text-info-ink" },
          ].map((x, k) => (
            <motion.div key={x.l} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 + k * 0.1 }} className="rounded-[18px] border border-border bg-surface p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{x.l}</p>
              <p className={cn("mt-1 font-display text-2xl font-bold tnum", x.c)}>{x.v}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button variant="secondary" onClick={onExit}>{p.again}</Button>
          <Button onClick={() => nav("/student")}>{p.home}</Button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-2xl flex-col">
      <div className="flex items-center gap-3">
        <Button size="icon" variant="ghost" aria-label={p.exit} onClick={() => setConfirm(true)}><X className="size-5" /></Button>
        <div className="flex-1"><ProgressBar value={(i + (checked ? 1 : 0)) / questions.length} tone="fire" height={12} label={`${i + 1}/${questions.length}`} /></div>
        {mode === "exam" && <span className="flex items-center gap-1 text-sm font-semibold text-muted tnum"><Timer className="size-4" />{mmss}</span>}
        <Button size="icon" variant="ghost" aria-label={p.sound} aria-pressed={sound} onClick={() => setSound(!sound)}>
          {sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={q.id} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ type: "spring", stiffness: 380, damping: 34 }} className="mt-8 flex-1">
          <Badge>{q.topic}</Badge>
          <h2 className="mt-3 font-display text-xl font-bold leading-snug md:text-2xl"><MathText text={q.text} /></h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={q.text.replace(/\$/g, "")}>
            {q.options?.map((o, k) => {
              const isRight = checked && o === q.answer;
              const isWrong = checked && o === picked && !ok;
              return (
                <motion.button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={picked === o}
                  disabled={checked}
                  whileTap={{ scale: 0.97 }}
                  animate={isWrong ? { x: [0, -8, 8, -5, 5, 0] } : isRight ? { scale: [1, 1.04, 1] } : undefined}
                  onClick={() => setPicked(o)}
                  className={cn(
                    "flex min-h-16 items-center gap-3 rounded-[18px] border-2 px-4 py-3 text-left text-lg transition-colors",
                    isRight ? "border-success bg-success-soft" : isWrong ? "border-ember bg-ember-soft" : picked === o ? "border-primary bg-primary-soft/50" : "border-border bg-surface hover:border-border-strong",
                    "border-b-4",
                  )}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-border text-sm font-bold text-muted">{k + 1}</span>
                  <MathText text={o} />
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="sticky bottom-20 mt-8 lg:bottom-4">
        <AnimatePresence mode="wait">
          {checked ? (
            <motion.div key="fb" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} className={cn("rounded-[22px] p-4 shadow-soft-lg", ok ? "bg-success-soft" : "bg-ember-soft")}>
              <div className="flex items-start gap-3">
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-white", ok ? "bg-success" : "bg-ember")}>{ok ? <Check className="size-5" /> : <X className="size-5" />}</span>
                <div className="min-w-0 flex-1">
                  <p className={cn("font-display text-lg font-bold", ok ? "text-success-ink" : "text-ember-ink")}>{ok ? p.correctLines[i % p.correctLines.length] : p.wrong}</p>
                  {!ok && <p className="text-sm">{p.rightAnswer}: <b><MathText text={q.answer} /></b></p>}
                  <p className="mt-1 text-sm"><MathText text={q.explanation} /></p>
                </div>
              </div>
              <Button className="mt-3" block size="lg" variant={ok ? "success" : "danger"} onClick={next}>{p.next}</Button>
            </motion.div>
          ) : (
            <motion.div key="chk" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Button block size="lg" variant="fire" disabled={!picked} onClick={check}>{p.check}</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        size="sm"
        title={p.exitConfirm}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>{t.common.cancel}</Button>
            <Button variant="danger" onClick={onExit}>{p.exit}</Button>
          </>
        }
      />
    </div>
  );
}

export default function PracticePage() {
  const [sp, setSp] = useSearchParams();
  const mode = sp.get("mode") as Mode | null;
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["practice", mode], queryFn: () => api.getPractice(mode!), enabled: !!mode, staleTime: 0 });
  const [run, setRun] = useState(0);

  if (mode) {
    if (isError) return <ErrorState onRetry={() => void refetch()} />;
    if (isLoading || !data)
      return (
        <div className="mx-auto max-w-2xl space-y-4" role="status" aria-label={t.common.loading}>
          <Skeleton className="h-3" /><Skeleton className="h-10 w-2/3" />
          <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
        </div>
      );
    if (!data.length) return <EmptyState mood="happy" title="Hozircha xato yoʻq. Tekshirilgan ishlaringizdagi xatolar shu yerda mashq boʻlib chiqadi." action={t.common.back} onAction={() => setSp({}, { replace: true })} />;
    return <Quiz key={run} mode={mode} questions={data} onExit={() => { setRun(run + 1); setSp({}, { replace: true }); }} />;
  }

  return (
    <Page className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center gap-4">
        <Uchqun mood="happy" size={72} />
        <div>
          <h1 className="font-display text-2xl font-bold md:text-3xl">{p.title}</h1>
          <p className="text-muted">{p.subtitle}</p>
        </div>
      </div>
      <div className="grid gap-4">
        {MODES.map((m, k) => (
          <motion.button
            key={m.id}
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: k * 0.06 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setSp({ mode: m.id })}
            className="card flex items-center gap-4 p-5 text-left hover:border-border-strong"
          >
            <span className={cn("grid size-14 shrink-0 place-items-center rounded-[16px]", m.tone)}><m.icon className="size-7" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-semibold">{p.modes[m.id].title}</span>
              <span className="block text-sm text-muted">{p.modes[m.id].body}</span>
            </span>
            <Badge>{p.questions(COUNTS[m.id])}</Badge>
          </motion.button>
        ))}
      </div>
    </Page>
  );
}
