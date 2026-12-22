/**
 * /student/tutor — doska olamining eshigi.
 * Chapda kutubxona (namunaviy va oʻzim soʻragan darslar), markazda Uchqun, takliflar va savol maydoni.
 */
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowUp, Check, Image as ImageIcon, Loader2, Menu, Moon, PenSquare, Search, Sun, Volume2, X } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import type { BoardState, Item } from "./board/engine";
import { Defs } from "./board/Board";
import { Pizza } from "./board/primitives/Pizza";
import { Scale } from "./board/primitives/Scale";
import type { ActionOf } from "./scenario";
import { LESSONS, type LessonInfo } from "./lessons";
import { doneLessons } from "./progress";
import { newLessonId, tutorApi, useLessons, type Lesson } from "./store";
import { useBoardTheme } from "./TutorWorld";
import { t } from "@/i18n";
import { SmartCamera, requestMotion } from "@/features/camera/SmartCamera";

const tt = t.tutorBoard;
const NO_STATE = {} as BoardState;

function prim<A extends { do: string }>(a: A) {
  return { a, item: { key: `thumb-${a.do}`, a, step: 0 } as unknown as Item & { a: A }, live: true, state: NO_STATE };
}

/** Kartochka va kutubxonadagi jonli rasmcha — doskaning oʻz "gʻishtlari" */
function Art({ kind }: { kind: LessonInfo["art"] }) {
  if (kind === "pizza") {
    const a: ActionOf<"pizza"> = { do: "pizza", id: "t", at: [3, 3], r: 2.6, slices: 6, colors: ["fire", "fire", "fire", "gold", "gold", null] };
    return (
      <svg viewBox="0 0 240 240" className="h-full w-full" aria-hidden>
        <Defs />
        <Pizza {...prim(a)} />
      </svg>
    );
  }
  const a: ActionOf<"scale"> = { do: "scale", id: "t", at: [7.2, 2.2], left: ["x", "x", "x", "5"], right: ["20"], tilt: 0 };
  return (
    <svg viewBox="-70 -40 716 420" className="h-full w-full" aria-hidden>
      <Defs />
      <Scale {...prim(a)} />
    </svg>
  );
}

/** Takliflar: namunaviy darsga mos kelsa — darhol ochiladi (ovozli), boʻlmasa AI tayyorlaydi */
const SUGGEST: { text: string; icon: string; lesson?: string }[] = [
  { text: "½ + ⅓ ni qanday qoʻshaman?", icon: "🍕", lesson: "kasrlar" },
  { text: "3x + 5 = 20 tenglamani yech", icon: "⚖️", lesson: "tenglama" },
  { text: "40 000 soʻmning 25% i qancha?", icon: "💸" },
  { text: "2(x − 3) = 10", icon: "✏️" },
];

function matchSample(q: string): string | undefined {
  const s = q.toLowerCase().replace(/\s+/g, "");
  if (/(1\/2|½)\+(1\/3|⅓)/.test(s)) return "kasrlar";
  if (s.includes("3x+5=20")) return "tenglama";
  return undefined;
}

function StatusDot({ l }: { l: Lesson }) {
  if (l.status === "ready") return <span className="size-2 shrink-0 rounded-full bg-[#22C38E]" />;
  if (l.status === "failed") return <span className="size-2 shrink-0 rounded-full bg-[#FF6B6B]" />;
  return <Loader2 className="size-3.5 shrink-0 animate-spin text-[#FFB27A]" />;
}

function Library({ query, setQuery, onNew, onClose }: { query: string; setQuery: (s: string) => void; onNew: () => void; onClose?: () => void }) {
  const { theme, toggle } = useBoardTheme();
  const mine = useLessons((s) => s.lessons);
  const done = doneLessons();
  const q = query.trim().toLowerCase();
  const samples = LESSONS.filter((l) => !q || `${l.headline} ${l.sub}`.toLowerCase().includes(q));
  const own = mine.filter((l) => !q || `${l.title} ${l.question}`.toLowerCase().includes(q));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))]">
        <Uchqun mood="happy" size={30} />
        <span className="flex-1 font-display text-[17px] font-bold">{tt.brand}</span>
        <button type="button" onClick={toggle} aria-label={tt.theme} className="tutor-side-icon">
          {theme === "night" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </button>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={tt.close} className="tutor-side-icon">
            <X className="size-5" />
          </button>
        )}
      </div>
      <label className="mx-3 flex h-11 items-center gap-2 rounded-full border border-white/10 bg-white/6 px-3.5 text-white/60 focus-within:border-white/25">
        <Search className="size-4 shrink-0" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt.search} className="w-full bg-transparent text-[15px] text-white outline-none placeholder:text-white/45" />
      </label>
      <button type="button" onClick={onNew} className="tutor-side-row mx-3 mt-2">
        <PenSquare className="size-[18px]" /> <span className="font-semibold">{tt.newLesson}</span>
      </button>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <p className="tutor-side-head">{tt.samples}</p>
        {samples.map((l) => (
          <Link key={l.id} to={`/student/tutor/${l.id}`} onClick={onClose} className="tutor-side-row">
            <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-white/8 p-0.5">
              <Art kind={l.art} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{l.headline}</span>
              <span className="flex items-center gap-1 text-[12px] text-white/50">
                <Volume2 className="size-3" /> {tt.steps(l.scenario.steps.length)}
              </span>
            </span>
            {done.includes(l.id) && <Check className="size-4 text-[#6EE7B7]" />}
          </Link>
        ))}

        <p className="tutor-side-head mt-4">{tt.mine}</p>
        {own.length === 0 && <p className="px-2 text-[13px] leading-snug text-white/45">{tt.noMine}</p>}
        {own.map((l) => (
          <Link key={l.id} to={`/student/tutor/${l.id}`} onClick={onClose} className="tutor-side-row">
            <StatusDot l={l} />
            <span className="min-w-0 flex-1 truncate text-[14px]">{l.title}</span>
          </Link>
        ))}
      </div>

      <Link to="/student" className="tutor-side-row mx-3 mb-[max(12px,env(safe-area-inset-bottom))]">
        <ArrowLeft className="size-[18px]" /> <span className="font-semibold">{tt.back}</span>
      </Link>
    </div>
  );
}

function AskBox({ inputRef }: { inputRef: React.RefObject<HTMLTextAreaElement | null> }) {
  const nav = useNavigate();
  const add = useLessons((s) => s.add);
  const update = useLessons((s) => s.update);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [cam, setCam] = useState(false);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  const ask = (q: string, sample?: string) => {
    const question = q.trim();
    if (!question && !photo) return;
    const hit = sample ?? (!photo ? matchSample(question) : undefined);
    if (hit) return nav(`/student/tutor/${hit}`);
    const id = newLessonId();
    add({ id, title: question.slice(0, 60) || tt.photo, question, photo: !!photo, status: "queued", created_at: new Date().toISOString() });
    tutorApi
      .create({ text: question || undefined, photo })
      .then((r) => update(id, { job: r.id }))
      .catch((e: unknown) => update(id, { status: "failed", error: e instanceof Error && e.message !== "network" ? e.message : tt.noAi }));
    setText("");
    setPhoto(null);
    nav(`/student/tutor/${id}`);
  };

  return (
    <div className="w-full">
      <div className="tutor-chips">
        {SUGGEST.map((s, i) => (
          <motion.button
            key={s.text}
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 + i * 0.05 }}
            onClick={() => ask(s.text, s.lesson)}
            className="tutor-chip"
          >
            <span aria-hidden>{s.icon}</span> {s.text}
            {s.lesson && <Volume2 className="size-3.5 shrink-0 text-[#FFB27A]" />}
          </motion.button>
        ))}
      </div>
      <form
        className="tutor-ask"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        {preview && (
          <div className="relative mb-2 w-fit">
            <img src={preview} alt={tt.photoAdded} className="h-16 rounded-[10px] object-cover" />
            <button type="button" onClick={() => setPhoto(null)} aria-label={tt.removePhoto} className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-black/70">
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <textarea
          ref={inputRef}
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(text);
            }
          }}
          placeholder={tt.askPh}
          className="max-h-32 min-h-[28px] w-full resize-none bg-transparent px-1 text-[16px] text-white outline-none placeholder:text-white/45"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              requestMotion();
              setCam(true);
            }}
            aria-label={tt.photo}
            className="tutor-ask-tool"
          >
            <ImageIcon className="size-[18px]" /> <span>{tt.photo}</span>
          </button>
          <SmartCamera open={cam} onClose={() => setCam(false)} onFiles={(f) => setPhoto(f[0] ?? null)} />
          <span className="flex-1" />
          <button type="submit" aria-label={tt.send} disabled={!text.trim() && !photo} className="tutor-send">
            <ArrowUp className="size-5" />
          </button>
        </div>
      </form>
    </div>
  );
}

export default function TutorHome() {
  const [query, setQuery] = useState("");
  const [drawer, setDrawer] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const done = doneLessons();
  const onNew = () => {
    setDrawer(false);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  return (
    <div className="tutor-home">
      <aside className="tutor-library max-lg:hidden">
        <Library query={query} setQuery={setQuery} onNew={onNew} />
      </aside>
      <AnimatePresence>
        {drawer && (
          <>
            <motion.div key="shade" className="fixed inset-0 z-[70] bg-black/55 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              key="drawer"
              className="tutor-library is-drawer lg:hidden"
              initial={{ x: "-105%" }}
              animate={{ x: 0 }}
              exit={{ x: "-105%" }}
              transition={{ type: "spring", stiffness: 340, damping: 36 }}
            >
              <Library query={query} setQuery={setQuery} onNew={onNew} onClose={() => setDrawer(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="tutor-home-main">
        <div className="flex items-center justify-between px-3 pt-[max(10px,env(safe-area-inset-top))] lg:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label={tt.library} className="tutor-glass-btn">
            <Menu className="size-5" />
          </button>
          <span className="font-display text-[15px] font-bold text-white/85">{tt.brand}</span>
          <span className="w-11" />
        </div>

        <div className="tutor-home-scroll">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center px-4">
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mt-auto flex flex-col items-center pt-4 text-center">
              <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}>
                <Uchqun mood="happy" size={84} />
              </motion.div>
              <h1 className="mt-3 font-display text-[28px] font-bold leading-tight md:text-[40px]">{tt.homeTitle}</h1>
              <p className="board-hand mt-0.5 text-[21px] text-white/75 md:text-[26px]">{tt.homeHand}</p>
            </motion.div>

            {/* namunaviy darslar */}
            <div className="mb-auto mt-6 grid w-full grid-cols-2 gap-3 md:mt-8 md:gap-4">
              {LESSONS.map((l, i) => (
                <motion.div key={l.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
                  <Link to={`/student/tutor/${l.id}`} className="tutor-topic" style={{ "--tint": l.tint } as React.CSSProperties}>
                    <div className="tutor-topic-art">
                      <Art kind={l.art} />
                    </div>
                    <div className="px-3 pb-3 md:px-4 md:pb-4">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] md:text-[11px]" style={{ color: l.tint }}>
                        <Volume2 className="size-3" /> {tt.sample}
                        {done.includes(l.id) && <Check className="ml-auto size-3.5 text-[#6EE7B7]" />}
                      </p>
                      <h2 className="mt-1 font-display text-[16px] font-bold leading-tight text-white md:text-[20px]">{l.headline}</h2>
                      <p className="mt-0.5 text-[12px] text-white/60 md:text-[14px]">{l.sub}</p>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>

            <div className="sticky bottom-0 w-full pb-[max(12px,env(safe-area-inset-bottom))] pt-5">
              <AskBox inputRef={inputRef} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
