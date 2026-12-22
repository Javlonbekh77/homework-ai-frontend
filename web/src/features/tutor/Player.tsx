/**
 * Doska pleyeri: butun ekran — doska (cheksiz fazo), ustida suzib turuvchi ixcham boshqaruv.
 * Vaqt rAF bilan yuradi (ovoz boʻlsa — ovoz soati bilan); React faqat ochilgan harakatlar soni
 * yoki joriy soʻz oʻzgarganda qayta chiziladi.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { mouth, mouthAt } from "./talk";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ChevronLeft, ChevronRight, HelpCircle, ListOrdered, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import type { Action, Quiz, Scenario } from "./scenario";
import { defaultTiming } from "./timing";
import { Board, type Insets } from "./board/Board";
import { planStep, revealedAt, type StepPlan } from "./board/engine";
import { pizzaTiming } from "./board/primitives/Pizza";
import { audioAllowed, setSoundOn, sfx, sound, unlock } from "./sfx";
import { useBoardTheme } from "./TutorWorld";
import { loadVoice, type Voice } from "./voice";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const tt = t.tutorBoard;
const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

const MemoBoard = memo(Board);

/** harakat chizilganda chiqadigan tovush */
function soundFor(a: Action) {
  switch (a.do) {
    case "write_math":
    case "transform":
      sfx.chalk(Math.min(1.4, 0.4 + a.tex.length / 30));
      if (a.do === "transform") sfx.whoosh(true);
      break;
    case "write_text":
      sfx.chalk(Math.min(1.4, 0.3 + a.text.length / 22));
      break;
    case "arrow":
    case "line":
    case "underline":
    case "cross_out":
      sfx.chalk(0.5);
      break;
    case "sticker":
      sfx.pop();
      sfx.sparkle();
      break;
    case "box":
      sfx.ding();
      break;
    case "note":
      sfx.pop();
      break;
    case "pizza": {
      sfx.pop();
      const tm = pizzaTiming(a);
      tm.cuts.forEach((s) => window.setTimeout(sfx.cut, s * 1000));
      tm.pops.forEach((s) => window.setTimeout(sfx.clink, s * 1000));
      break;
    }
    case "scale":
      window.setTimeout(sfx.thud, 550);
      break;
    case "camera":
      sfx.whoosh(true);
      break;
  }
}

/** Subtitr: bir vaqtda koʻpi bilan 7 soʻz; aytilganlar oq, joriy — yorqin, keyingilar xira */
function Subtitle({ plan, word }: { plan: StepPlan; word: number }) {
  const chunks = useMemo(() => {
    const out: number[][] = [];
    let cur: number[] = [];
    plan.words.forEach((w, i) => {
      cur.push(i);
      if (cur.length >= 7 || (/[.!?,;:—]$/.test(w.word) && cur.length >= 3)) {
        out.push(cur);
        cur = [];
      }
    });
    if (cur.length) out.push(cur);
    return out;
  }, [plan]);
  const ci = Math.max(0, chunks.findIndex((c) => c.includes(Math.max(word, 0))));
  const chunk = chunks[ci] ?? [];
  return (
    <div className="flex min-h-[52px] items-end justify-center px-3">
      <AnimatePresence mode="wait">
        {word >= 0 && (
          <motion.p key={ci} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="tutor-subtitle" aria-hidden>
            {chunk.map((i) => (
              <span key={i} className={cn("transition-colors duration-150", i < word ? "text-white" : i === word ? "tutor-word-now" : "text-white/35")}>
                {plan.words[i].word}{" "}
              </span>
            ))}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Savol kartasi: dars toʻxtaydi, bola javob tanlaydi */
function QuizCard({ quiz, onDone }: { quiz: Quiz; onDone: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState<number[]>([]);
  const ok = picked === quiz.answer;
  const pick = (i: number) => {
    if (ok) return;
    unlock();
    setPicked(i);
    if (i === quiz.answer) {
      sfx.ding();
      sfx.sparkle();
      window.setTimeout(onDone, 1100);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, i]);
    }
  };
  return (
    <motion.div className="tutor-quiz" initial={{ y: 30, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 24 }}>
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB27A]">{tt.quizLabel}</p>
      <p className="mt-1 font-display text-[19px] font-bold leading-snug text-white">{quiz.q}</p>
      <div className="mt-3 grid gap-2">
        {quiz.options.map((o, i) => {
          const isWrong = wrong.includes(i);
          const isRight = ok && i === quiz.answer;
          return (
            <motion.button
              key={i}
              type="button"
              onClick={() => pick(i)}
              disabled={isWrong}
              animate={picked === i && isWrong ? { x: [0, -8, 8, -5, 5, 0] } : isRight ? { scale: [1, 1.04, 1] } : {}}
              transition={{ duration: 0.4 }}
              className={cn("tutor-quiz-opt", isWrong && "is-wrong", isRight && "is-right")}
            >
              <span className="tutor-quiz-key">{isRight ? "✓" : isWrong ? "✗" : String.fromCharCode(65 + i)}</span>
              <span className="flex-1 text-left">{o}</span>
            </motion.button>
          );
        })}
      </div>
      <AnimatePresence>
        {wrong.length > 0 && !ok && (
          <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-2.5 text-[14px] font-medium text-[#FFD29A]">
            🤔 {tt.tryAgain} {quiz.hint}
          </motion.p>
        )}
        {ok && (
          <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-2.5 font-display text-[16px] font-bold text-[#6EE7B7]">
            {tt.correct}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function IconBtn({ label, onClick, children, disabled, className }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; className?: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn("tutor-icon-btn", className)}>
      {children}
    </button>
  );
}

/** "Matn": har qadam raqamlangan qator; bosilsa — oʻsha qadamga oʻtadi */
function TextPanel({ scenario, step, onGo, onConfused, onClose }: { scenario: Scenario; step: number; onGo: (i: number) => void; onConfused: () => void; onClose: () => void }) {
  const cur = useRef<HTMLLIElement>(null);
  useEffect(() => {
    cur.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <div>
          <p className="font-display text-base font-semibold text-white">{tt.text}</p>
          <p className="text-xs text-white/55">{tt.textHint}</p>
        </div>
        <IconBtn label={tt.close} onClick={onClose}>
          <X className="size-5" />
        </IconBtn>
      </div>
      <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
        {scenario.steps.map((s, i) => (
          <li key={s.id} ref={i === step ? cur : undefined}>
            <button
              type="button"
              onClick={() => onGo(i)}
              className={cn(
                "flex w-full gap-3 rounded-[14px] px-2.5 py-2.5 text-left text-[14px] leading-snug transition-colors",
                i === step ? "bg-white/12 text-white" : i < step ? "text-white/80 hover:bg-white/6" : "text-white/45 hover:bg-white/6",
              )}
            >
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold", i === step ? "bg-[#F2600C] text-white" : "border border-white/25")}>{i + 1}</span>
              <span className="font-medium">{s.say}</span>
            </button>
            {i === step && (
              <button type="button" onClick={onConfused} className="ml-11 mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[#FFB27A] hover:bg-white/8">
                <HelpCircle className="size-3.5" /> {tt.confused}
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function useWide() {
  const q = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** element balandligini kuzatish (doska shu joylardan tashqarisiga sigʻdiriladi) */
function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, h] as const;
}

export function Player({ scenario, lessonId, backTo = "/student/tutor", onFinish }: { scenario: Scenario; lessonId?: string; backTo?: string; onFinish?: () => void }) {
  const reduce = !!useReducedMotion();
  const wide = useWide();
  const [voice, setVoice] = useState<Voice | null>(null);
  useEffect(() => {
    if (lessonId) void loadVoice(lessonId).then(setVoice);
  }, [lessonId]);

  const plans = useMemo(() => scenario.steps.map((s) => planStep(s, defaultTiming, voice?.[s.id]?.words)), [scenario, voice]);
  const n = scenario.steps.length;
  const { ready } = useBoardTheme();
  // sahifaga bosib kelingan boʻlsa — dars darhol oʻzi boshlanadi; havola toʻgʻridan ochilgan boʻlsa, bitta bosish kerak (brauzer ovozni bloklaydi)
  const [started, setStarted] = useState(() => audioAllowed());
  const [quiz, setQuiz] = useState<number | null>(null);
  const quizDone = useRef(-1);
  const [step, setStep] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [word, setWord] = useState(-1);
  const [epoch, setEpoch] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [panel, setPanel] = useState(false);
  const [soundOn, setSound] = useState(sound.on);
  const tRef = useRef(0);
  const stepRef = useRef(0);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const audios = useRef<Record<string, HTMLAudioElement>>({});
  const finish = useRef(onFinish);
  finish.current = onFinish;

  // ovoz fayllari oldindan yuklanadi
  useEffect(() => {
    if (!voice) return;
    const map: Record<string, HTMLAudioElement> = {};
    for (const [id, v] of Object.entries(voice)) {
      const a = new Audio(v.audio);
      a.preload = "auto";
      a.muted = !sound.on;
      map[id] = a;
    }
    audios.current = map;
    sound.duck = 0.6;
    return () => {
      Object.values(map).forEach((a) => a.pause());
      audios.current = {};
      sound.duck = 1;
    };
  }, [voice]);

  const paintBars = useCallback(() => {
    barRefs.current.forEach((el, i) => {
      if (!el) return;
      const f = i < stepRef.current ? 1 : i > stepRef.current ? 0 : Math.min(1, tRef.current / plans[i].duration);
      el.style.transform = `scaleX(${f})`;
    });
  }, [plans]);

  const go = useCallback(
    (i: number, play = true) => {
      const k = Math.max(0, Math.min(n - 1, i));
      Object.values(audios.current).forEach((a) => a.pause());
      stepRef.current = k;
      tRef.current = 0;
      setStep(k);
      setRevealed(0);
      setWord(-1);
      setEpoch((e) => e + 1);
      setEnded(false);
      setStarted(true);
      setQuiz(null);
      quizDone.current = -1;
      setPlaying(play);
      paintBars();
    },
    [n, paintBars],
  );

  // vaqt chizigʻi
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last) * speed;
      last = now;
      const s = stepRef.current;
      const plan = plans[s];
      const au = audios.current[scenario.steps[s].id];
      // ovoz boʻlsa — soat ovozniki (subtitr soʻzma-soʻz mos tushadi)
      if (au && !au.paused && !au.ended && au.currentTime > 0) tRef.current = au.currentTime * 1000;
      else tRef.current += dt;
      if (tRef.current >= plan.duration) {
        const q = scenario.steps[s].quiz;
        if (q && quizDone.current !== s) {
          // savol: dars toʻxtaydi, javobni kutadi
          tRef.current = plan.duration;
          setRevealed(plan.triggers.length);
          setWord(-1);
          setPlaying(false);
          setQuiz(s);
          paintBars();
          sfx.pop();
          return;
        }
        if (s < n - 1) {
          // keyingi qadam: doska saqlanadi (epoch oʻzgarmaydi), yangi harakatlar ustiga chiziladi
          stepRef.current = s + 1;
          tRef.current = 0;
          setStep(s + 1);
          setRevealed(0);
          setWord(-1);
          sfx.step();
        } else {
          tRef.current = plan.duration;
          setRevealed(plan.triggers.length);
          setPlaying(false);
          setEnded(true);
          paintBars();
          sfx.success();
          finish.current?.();
          return;
        }
      } else {
        const r = revealedAt(plan, tRef.current);
        setRevealed((p) => (p === r ? p : r));
        let w = -1;
        while (w + 1 < plan.words.length && plan.words[w + 1].start <= tRef.current) w++;
        mouth.set(mouthAt(plan.words, tRef.current));
        setWord((p) => (p === w ? p : w));
      }
      paintBars();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      mouth.set(0);
    };
  }, [playing, speed, plans, n, paintBars, scenario]);

  // avtostart
  const auto = useRef(false);
  useEffect(() => {
    if (!ready || auto.current || !started) return;
    unlock();
    const id = window.setTimeout(() => {
      if (auto.current) return;
      auto.current = true;
      setPlaying(true);
    }, 450);
    return () => window.clearTimeout(id);
  }, [ready, started]);

  const answered = () => {
    if (quiz === null) return;
    quizDone.current = quiz;
    setQuiz(null);
    setPlaying(true);
  };

  // ovozni pleyer holatiga bogʻlash
  useEffect(() => {
    const au = audios.current[scenario.steps[step].id];
    Object.values(audios.current).forEach((a) => a !== au && a.pause());
    if (!au) return;
    if (playing) {
      const rate = voice?.[scenario.steps[step].id]?.rate ?? 1;
      au.preservesPitch = rate === 1; // tezlatilgan ovoz biroz ingichkalashadi — jonliroq eshitiladi
      au.playbackRate = speed * rate;
      if (!Number.isFinite(au.duration) || tRef.current < au.duration * 1000) {
        au.currentTime = tRef.current / 1000;
        void au.play().catch(() => {});
      }
    } else au.pause();
  }, [playing, step, speed, voice, epoch, scenario]);

  // chizilgan harakatlarga tovush
  const heard = useRef({ step: -1, n: 0 });
  useEffect(() => {
    if (heard.current.step !== step) heard.current = { step, n: 0 };
    if (!playing || revealed <= heard.current.n) {
      heard.current.n = Math.max(heard.current.n, revealed);
      return;
    }
    scenario.steps[step].actions.slice(heard.current.n, revealed).forEach(soundFor);
    heard.current.n = revealed;
  }, [revealed, step, playing, scenario]);

  const toggle = useCallback(() => {
    unlock();
    setStarted(true);
    auto.current = true;
    if (quiz !== null) return;
    if (ended) go(0);
    else setPlaying((p) => !p);
  }, [ended, go, quiz]);

  // klaviatura: boʻsh joy — pauza, ← → — qadamlar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight") go(stepRef.current + 1);
      else if (e.key === "ArrowLeft") go(stepRef.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, toggle]);

  const [topRef, topH] = useHeight<HTMLDivElement>();
  const [botRef, botH] = useHeight<HTMLDivElement>();
  const side = wide && panel ? 360 : 0;
  const insets: Insets = useMemo(() => ({ top: topH + 8, bottom: botH + 8, left: 8, right: side + 8 }), [topH, botH, side]);

  const plan = plans[step];
  const confused = () => {
    setSpeed(0.75);
    setPanel(false);
    go(step);
  };
  const flipSound = () => {
    unlock();
    const v = !soundOn;
    setSoundOn(v);
    setSound(v);
    Object.values(audios.current).forEach((a) => (a.muted = !v));
  };

  return (
    <div className="tutor-player">
      <MemoBoard scenario={scenario} step={step} revealed={revealed} epoch={epoch} reduce={reduce} insets={insets} />

      {/* yuqori: orqaga, nom, progress, tovush, matn */}
      <div ref={topRef} className="tutor-top" style={{ right: side }}>
        <div className="flex items-center gap-2">
          <Link to={backTo} aria-label={tt.toTopics} className="tutor-glass-btn">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="tutor-title">
            <p className="truncate font-display text-[15px] font-semibold leading-tight text-white">{scenario.title}</p>
            <p className="text-[12px] font-semibold text-white/55 tnum">{tt.stepOf(step + 1, n)}</p>
          </div>
          <button type="button" className="tutor-glass-btn" aria-label={soundOn ? tt.mute : tt.unmute} onClick={flipSound}>
            {soundOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </button>
          <button type="button" className={cn("tutor-glass-btn", panel && "is-on")} aria-label={tt.text} onClick={() => setPanel((p) => !p)}>
            <ListOrdered className="size-5" />
          </button>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5 px-1">
          {plans.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={tt.goStep(i + 1)}
              onClick={() => {
                unlock();
                go(i);
              }}
              className="group relative h-5 flex-1"
            >
              <span className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 overflow-hidden rounded-full bg-white/18 group-hover:bg-white/30">
                <span ref={(el) => void (barRefs.current[i] = el)} className="block h-full origin-left rounded-full bg-gradient-to-r from-[#FFC531] to-[#F2600C]" style={{ transform: "scaleX(0)" }} />
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* pastki: subtitr va boshqaruv */}
      <div ref={botRef} className="tutor-bottom" style={{ right: side }}>
        <AnimatePresence mode="wait">
          {quiz !== null && scenario.steps[quiz].quiz ? (
            <QuizCard key={`q${quiz}-${epoch}`} quiz={scenario.steps[quiz].quiz!} onDone={answered} />
          ) : (
            <Subtitle key="sub" plan={plan} word={ended ? -1 : word} />
          )}
        </AnimatePresence>
        <p className="sr-only" aria-live="polite">{scenario.steps[step].say}</p>
        <div className="tutor-dock">
          <IconBtn label={tt.replayStep} onClick={() => go(step)}>
            <RotateCcw className="size-5" />
          </IconBtn>
          <IconBtn label={tt.prev} onClick={() => go(step - 1)} disabled={step === 0}>
            <ChevronLeft className="size-7" />
          </IconBtn>
          <button type="button" onClick={toggle} aria-label={playing ? tt.pause : tt.play} className="tutor-play">
            {playing ? <Pause className="size-7" fill="currentColor" /> : ended ? <RotateCcw className="size-7" /> : <Play className="size-7 translate-x-0.5" fill="currentColor" />}
          </button>
          <IconBtn label={tt.next} onClick={() => go(step + 1)} disabled={step === n - 1}>
            <ChevronRight className="size-7" />
          </IconBtn>
          <IconBtn label={tt.speed} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>
            <span className="text-[13px] font-bold tnum">{speed}×</span>
          </IconBtn>
        </div>
      </div>

      {/* birinchi bosish: ovozga ruxsat va darsni boshlash */}
      <AnimatePresence>
        {!started && (
          <motion.div className="tutor-start" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            <motion.button
              type="button"
              onClick={toggle}
              className="tutor-start-card"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ scale: 1.08, opacity: 0 }}
              transition={{ delay: 0.15, type: "spring", stiffness: 220, damping: 20 }}
            >
              <span className="tutor-start-play">
                <Play className="size-9 translate-x-0.5" fill="currentColor" />
              </span>
              <span className="mt-4 block font-display text-xl font-bold text-white">{scenario.title}</span>
              <span className="mt-1 block text-sm text-white/60">{tt.startHint(n)}</span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {ended && (
          <motion.button type="button" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onClick={() => go(0)} className="tutor-replay" style={{ top: topH + 14, marginRight: side / 2 }}>
            <RotateCcw className="size-4" /> {tt.replayAll}
          </motion.button>
        )}
      </AnimatePresence>

      {/* matn: kompyuterda oʻng panel, telefonda pastdan chiqadi */}
      <AnimatePresence>
        {panel &&
          (wide ? (
            <motion.aside key="side" className="tutor-side" initial={{ x: 380 }} animate={{ x: 0 }} exit={{ x: 380 }} transition={{ type: "spring", stiffness: 320, damping: 34 }}>
              <TextPanel scenario={scenario} step={step} onGo={(i) => go(i)} onConfused={confused} onClose={() => setPanel(false)} />
            </motion.aside>
          ) : (
            <motion.div key="sheet-wrap" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
              <motion.div className="fixed inset-0 z-[80] bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPanel(false)} />
              <motion.div
                role="dialog"
                aria-label={tt.text}
                className="tutor-sheet"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 320, damping: 34 }}
              >
                <TextPanel
                  scenario={scenario}
                  step={step}
                  onGo={(i) => {
                    go(i);
                    setPanel(false);
                  }}
                  onConfused={confused}
                  onClose={() => setPanel(false)}
                />
              </motion.div>
            </motion.div>
          ))}
      </AnimatePresence>
    </div>
  );
}
