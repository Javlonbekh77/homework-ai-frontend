import { useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { AlertTriangle, Check, ChevronLeft, Dumbbell, HelpCircle, MessageCircleHeart, X } from "lucide-react";
import { api } from "@/data/api";
import type { ProblemStatus } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { NotebookSvg, notebookLines } from "@/design/Notebook";
import { Uchqun } from "@/design/Uchqun";
import { PagePhotos } from "@/design/PagePhotos";
import { Page } from "@/design/motion";
import { celebrate } from "@/design/confetti";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const r = t.student.result;
const icon: Record<ProblemStatus, { I: typeof Check; cls: string }> = {
  correct: { I: Check, cls: "bg-success-soft text-success-ink" },
  incorrect: { I: X, cls: "bg-ember-soft text-ember-ink" },
  uncertain: { I: HelpCircle, cls: "bg-gold-soft text-gold-ink" },
  missing: { I: HelpCircle, cls: "bg-surface-2 text-muted" },
};

export default function ResultPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["result", id], queryFn: () => api.getResult(id) });
  const done = useRef(false);

  useEffect(() => {
    if (data && !done.current && (data.score ?? 0) >= 4) {
      done.current = true;
      celebrate(data.score === 5 ? "big" : "small");
    }
  }, [data]);

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  // bulut rejimi: ish yuborildi, o'qituvchi (yoki AI) hali baholamagan
  if (data.status === "submitted" || data.status === "checking") {
    return (
      <Page className="mx-auto max-w-2xl space-y-5">
        <Link to="/student/tasks" className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
          <ChevronLeft className="size-4" /> {r.back}
        </Link>
        <Card className="flex flex-col items-center p-6 text-center">
          <Uchqun mood="thinking" size={88} />
          <h1 className="mt-3 font-display text-2xl font-bold">Ishingiz yuborildi</h1>
          <p className="mt-1.5 text-muted">{data.homework_title}. Baholangach shu yerda ko'rinadi va xabar keladi.</p>
        </Card>
        {!!data.page_urls?.length && (
          <Card className="overflow-hidden">
            <p className="border-b border-border px-5 py-3 font-display font-semibold">{r.notebook}</p>
            <PagePhotos urls={data.page_urls} />
          </Card>
        )}
      </Page>
    );
  }

  const score = data.score ?? 0;
  const firstErr = data.problems.findIndex((p) => p.status === "incorrect");
  const err = firstErr >= 0 ? data.problems[firstErr] : null;
  const xp = 20 + (score === 5 ? 10 : 0);
  const tone = score >= 5 ? "text-success-ink" : score === 4 ? "text-info-ink" : score === 3 ? "text-gold-ink" : "text-ember-ink";

  const askTutor = () => {
    const q = err ? `${err.problem_number}-misolda xato qildim: men ${err.student_answer} deb yozdim, toʻgʻrisi ${err.expected_answer}. Nima uchun?` : `${data.homework_title} boʻyicha tushuntirib bering`;
    nav(`/student/tutor?q=${encodeURIComponent(q)}`);
  };

  return (
    <Page className="mx-auto max-w-4xl space-y-5">
      <Link to="/student/tasks?tab=graded" className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
        <ChevronLeft className="size-4" /> {r.back}
      </Link>

      {/* Baho */}
      <Card className="relative overflow-hidden p-6 text-center md:p-8">
        <div aria-hidden className="absolute inset-x-0 -top-24 mx-auto size-72 rounded-full bg-primary/10 glow" />
        <div className="relative flex flex-col items-center gap-4 md:flex-row md:text-left">
          <Uchqun mood={score >= 4 ? "victory" : score === 3 ? "happy" : "thinking"} size={110} />
          <div className="flex-1">
            <p className="text-sm font-semibold text-muted">{data.homework_title}</p>
            <p className="mt-1 font-display text-2xl font-bold">{score >= 5 ? r.great : score === 4 ? r.good : r.ok}</p>
            <p className="mt-1 text-muted tnum">{r.correct(data.correct_count, data.total_problems)}</p>
          </div>
          <div className="flex items-center gap-5">
            <motion.div initial={{ scale: 0.3, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 12, delay: 0.2 }} className="text-center">
              <p className={cn("font-display text-7xl font-bold leading-none tnum", tone)}>{score || "—"}</p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">{r.score}</p>
            </motion.div>
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.6 }}>
              <Badge tone="primary" className="!px-3 !py-1.5 font-display !text-base">+{xp} XP</Badge>
            </motion.div>
          </div>
        </div>
      </Card>

      {/* Birinchi xato */}
      {err && (
        <Card className="border-ember/40 p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-ember-soft text-ember-ink"><AlertTriangle className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-display font-semibold">{r.firstError} · {err.problem_number}-misol</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="rounded-[14px] bg-ember-soft/50 p-3">
                  <p className="text-xs text-muted">{r.yours}</p>
                  <p className="font-display text-lg font-bold line-through decoration-ember/60">{err.student_answer}</p>
                </div>
                <div className="rounded-[14px] bg-success-soft/50 p-3">
                  <p className="text-xs text-muted">{r.right}</p>
                  <p className="font-display text-lg font-bold">{err.expected_answer}</p>
                </div>
              </div>
              {err.errors[0] && (
                <p className="mt-3 text-[15px]"><b>{r.why}</b> {err.errors[0].description}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button icon={<MessageCircleHeart className="size-4" />} onClick={askTutor}>{r.askTutor}</Button>
                <Button variant="secondary" icon={<Dumbbell className="size-4" />} onClick={() => nav("/student/practice?mode=mistakes")}>{r.practice}</Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 md:grid-cols-[1fr_1.1fr]">
        <Card className="overflow-hidden">
          <p className="border-b border-border px-5 py-3 font-display font-semibold">{r.notebook}</p>
          {data.page_urls?.length ? (
            <PagePhotos urls={data.page_urls} />
          ) : (
            <NotebookSvg lines={notebookLines(data.problems)} seed={data.image_seed} firstErrorIndex={firstErr >= 0 ? firstErr : undefined} title={data.homework_title.split(":")[0]} className="h-auto w-full" />
          )}
        </Card>
        <Card className="p-5">
          <p className="mb-3 font-display font-semibold">{r.problems}</p>
          <ul className="space-y-2">
            {data.problems.map((p, i) => {
              const st = icon[p.status];
              return (
                <motion.li key={p.problem_number} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.05 }} className={cn("flex items-center gap-3 rounded-[14px] border p-3", i === firstErr ? "border-ember/50" : "border-border")}>
                  <span className={cn("grid size-9 place-items-center rounded-full", st.cls)}><st.I className="size-4" /></span>
                  <span className="font-display font-bold">{p.problem_number}.</span>
                  <span className="flex-1 text-sm tnum">{p.student_answer}{p.status !== "correct" && <span className="text-muted"> → {p.expected_answer}</span>}</span>
                </motion.li>
              );
            })}
          </ul>
          <div className="mt-4 rounded-[14px] bg-info-soft/60 p-3 text-sm">
            <p className="font-semibold text-info-ink">{r.feedback}</p>
            <p className="mt-0.5">{data.general_feedback}</p>
          </div>
          {!err && (
            <Button className="mt-4" block variant="secondary" icon={<MessageCircleHeart className="size-4" />} onClick={askTutor}>{r.askTutor}</Button>
          )}
        </Card>
      </div>
    </Page>
  );
}
