import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, Sparkles, X } from "lucide-react";
import { api } from "@/data/api";
import { CLOUD } from "@/data/cloud/config";
import { qk, useReviewQueue } from "@/data/hooks";
import type { UncertainReviewItem } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { CropSvg } from "@/design/Notebook";
import { Uchqun } from "@/design/Uchqun";
import { MathText } from "@/design/Math";
import { Page } from "@/design/motion";
import { celebrate } from "@/design/confetti";
import { toast } from "@/design/ui/Toast";
import { PageHeader } from "../shared/bits";
import { t } from "@/i18n";

const r = t.review;

/** O'quvchi topshirgan haqiqiy sahifa */
function PagePhoto({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ["submission", id], queryFn: () => api.getSubmission(id) });
  if (!data) return <div className="h-40 animate-pulse bg-surface-2" />;
  if (!data.page_urls?.length) return <p className="p-4 text-sm text-muted">Bu ishning rasmi bazada saqlanmagan</p>;
  return <div className="max-h-96 overflow-auto">{data.page_urls.map((u) => <img key={u} src={u} alt="Daftar sahifasi" className="w-full" />)}</div>;
}

export default function ReviewPage() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useReviewQueue();
  const [items, setItems] = useState<UncertainReviewItem[] | null>(null);
  const [exit, setExit] = useState<1 | -1>(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (data && items === null) {
      setItems(data);
      setTotal(data.length);
    }
  }, [data, items]);

  const decide = useCallback(
    (decision: "correct" | "incorrect") => {
      if (!items?.length) return;
      const [cur, ...rest] = items;
      setExit(decision === "correct" ? 1 : -1);
      setItems(rest);
      void api.reviewItem(cur.id, decision).then(() => qc.invalidateQueries({ queryKey: qk.review }));
      if (rest.length === 0) celebrate();
      toast.info(r.marked(decision === "correct" ? r.correct : r.incorrect), {
        onUndo: () => {
          void api.undoReview(cur).then(() => qc.invalidateQueries({ queryKey: qk.review }));
          setItems((list) => (list ? [cur, ...list.filter((x) => x.id !== cur.id)] : [cur]));
        },
      });
    },
    [items, qc],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input,textarea,select,[role=dialog]")) return;
      if (e.key === "ArrowRight") decide("correct");
      if (e.key === "ArrowLeft") decide("incorrect");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decide]);

  if (isLoading || (data && items === null)) return <SkeletonPage />;
  if (isError || !items) return <ErrorState onRetry={() => void refetch()} />;

  const cur = items[0];
  return (
    <Page>
      <PageHeader title={r.title} subtitle={items.length ? r.subtitle(items.length) : undefined} />
      {!cur ? (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-12 text-center">
          <Uchqun mood="victory" size={140} />
          <h2 className="mt-4 font-display text-2xl font-bold">{r.doneTitle}</h2>
          <p className="mt-2 max-w-sm text-muted">{r.doneBody}</p>
          <Link to="/teacher" className="mt-6"><Button>{t.checking.backHome}</Button></Link>
        </motion.div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <div className="mb-3 flex items-center justify-between text-sm text-muted">
            <span className="tnum">{total - items.length + 1} / {total}</span>
            <span className="hidden md:inline">{r.keys}</span>
          </div>
          <div className="relative">
            {items[1] && <div aria-hidden className="absolute inset-x-4 -bottom-2 top-2 rounded-[24px] border border-border bg-surface-2" />}
            <AnimatePresence mode="popLayout" custom={exit}>
              <motion.div
                key={cur.id}
                custom={exit}
                variants={{
                  enter: { opacity: 0, y: 16, scale: 0.97 },
                  center: { opacity: 1, y: 0, scale: 1, x: 0, rotate: 0 },
                  leave: (d: number) => ({ opacity: 0, x: d * 260, rotate: d * 8, transition: { duration: 0.28 } }),
                }}
                initial="enter"
                animate="center"
                exit="leave"
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.6}
                onDragEnd={(_, info) => {
                  if (info.offset.x > 120) decide("correct");
                  else if (info.offset.x < -120) decide("incorrect");
                }}
                className="relative"
              >
                <Card className="p-5 md:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{cur.student_name}</p>
                    <Badge size="sm">{cur.class_name}</Badge>
                    <span className="text-sm text-muted">· {cur.homework_title} · {cur.problem_number}-misol</span>
                  </div>
                  <div className="mt-4 overflow-hidden rounded-[16px] border border-border">
                    {CLOUD ? <PagePhoto id={cur.submission_id} /> : <CropSvg text={cur.ai_read} seed={cur.crop_seed} className="h-auto w-full" />}
                  </div>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-[14px] bg-surface-2 p-3">
                      <dt className="text-xs text-muted">{r.aiRead}</dt>
                      <dd className="mt-0.5 font-display text-lg font-bold"><MathText text={cur.ai_read} /></dd>
                    </div>
                    <div className="rounded-[14px] bg-surface-2 p-3">
                      <dt className="text-xs text-muted">{r.expected}</dt>
                      <dd className="mt-0.5 font-display text-lg font-bold"><MathText text={cur.expected_answer} /></dd>
                    </div>
                  </dl>
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <Sparkles className="size-4 text-primary" />
                    <span className="text-muted">{r.suggestion}:</span>
                    <b>{cur.ai_suggestion === "correct" ? r.sugCorrect : r.sugIncorrect}</b>
                    <span className="ml-auto text-muted tnum">{r.confidence(Math.round(cur.confidence * 100))}</span>
                  </div>
                </Card>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button size="lg" variant="danger" icon={<X className="size-5" />} onClick={() => decide("incorrect")}>{r.incorrect}</Button>
            <Button size="lg" variant="success" icon={<Check className="size-5" />} onClick={() => decide("correct")}>{r.correct}</Button>
          </div>
          <p className="mt-3 text-center text-sm text-muted">{r.left(items.length)}</p>
        </div>
      )}
    </Page>
  );
}
