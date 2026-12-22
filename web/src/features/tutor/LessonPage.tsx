/** /student/tutor/:id — darsning oʻzi: namunaviy yoki AI tayyorlagan (tayyor boʻlguncha — kutish ekrani) */
import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowLeft, Check, Loader2, RotateCcw } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import { Player } from "./Player";
import { lessonById } from "./lessons";
import { markDone } from "./progress";
import { checkScenario } from "./scenario";
import { STAGES, tutorApi, useLessons, type Lesson } from "./store";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const tt = t.tutorBoard;

/** server ishini kuzatish: har 2 soniyada holatni soʻraydi */
function useJob(l: Lesson | undefined) {
  const update = useLessons((s) => s.update);
  const id = l?.id;
  const job = l?.job;
  const live = !!l && l.status !== "ready" && l.status !== "failed";
  useEffect(() => {
    if (!id || !job || !live) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await tutorApi.get(job);
        if (stop) return;
        if (r.status === "ready" && r.scenario) {
          const c = checkScenario(r.scenario);
          if (!c.ok) update(id, { status: "failed", error: c.errors[0] });
          else update(id, { status: "ready", scenario: c.scenario, problem_text: r.problem_text });
          return;
        }
        update(id, { status: r.status, problem_text: r.problem_text, error: r.error });
        if (r.status === "failed") return;
      } catch (e) {
        if (stop) return;
        if (e instanceof Error && /404/.test(e.message)) return update(id, { status: "failed", error: e.message });
      }
      window.setTimeout(() => void tick(), 2000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [id, job, live, update]);
}

function Waiting({ l }: { l: Lesson }) {
  const remove = useLessons((s) => s.remove);
  const failed = l.status === "failed";
  const at = STAGES.indexOf(l.status);
  return (
    <div className="tutor-home">
      <div className="absolute left-3 top-[max(10px,env(safe-area-inset-top))] z-10">
        <Link to="/student/tutor" aria-label={tt.toTopics} className="tutor-glass-btn">
          <ArrowLeft className="size-5" />
        </Link>
      </div>
      <div className="relative mx-auto flex w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <motion.div animate={failed ? {} : { rotate: [0, -6, 6, 0], y: [0, -6, 0] }} transition={{ duration: 2.4, repeat: Infinity }}>
          <Uchqun mood={failed ? "sleepy" : "thinking"} size={96} />
        </motion.div>
        <h1 className="mt-4 font-display text-[24px] font-bold">{failed ? tt.failedTitle : tt.waitTitle}</h1>
        <p className="board-hand mt-1 text-[20px] text-white/70">«{l.question || l.title}»</p>
        {failed ? (
          <>
            <p className="mt-3 text-[14px] leading-snug text-white/65">{l.error || tt.noAi}</p>
            <div className="mt-5 flex gap-2">
              <Link to="/student/tutor/kasrlar" className="tutor-chip">🍕 {tt.trySample}</Link>
              <Link to="/student/tutor" onClick={() => remove(l.id)} className="tutor-chip">
                <RotateCcw className="size-4" /> {tt.remove}
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-3 text-[14px] leading-snug text-white/60">{tt.waitBody}</p>
            <ol className="mt-6 w-full space-y-2 text-left">
              {STAGES.slice(1, -1).map((s, i) => {
                const idx = i + 1;
                const state = at > idx ? "done" : at === idx || (at <= 0 && idx === 1) ? "now" : "todo";
                return (
                  <li key={s} className={cn("flex items-center gap-3 rounded-[14px] border px-4 py-3 text-[15px] font-semibold", state === "now" ? "border-[#FFB27A]/50 bg-white/8" : "border-white/10", state === "todo" && "text-white/40")}>
                    {state === "done" ? <Check className="size-4 text-[#6EE7B7]" /> : state === "now" ? <Loader2 className="size-4 animate-spin text-[#FFB27A]" /> : <span className="size-4" />}
                    {tt.stage[s]}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}

export default function LessonPage() {
  const { id = "" } = useParams();
  const info = lessonById(id);
  const stored = useLessons((s) => s.lessons.find((l) => l.id === id));
  useJob(stored);
  if (info) return <Player key={id} scenario={info.scenario} lessonId={id} onFinish={() => markDone(id)} />;
  if (stored?.status === "ready" && stored.scenario) return <Player key={id} scenario={stored.scenario} />;
  if (stored) return <Waiting l={stored} />;
  return <Navigate to="/student/tutor" replace />;
}
