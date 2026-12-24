import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, RotateCcw } from "lucide-react";
import { api } from "@/data/api";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Avatar } from "@/design/ui/Avatar";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { Page } from "@/design/motion";
import { dateTime } from "@/features/teacher/shared/bits";
import { Countdown } from "../shared";
import { t } from "@/i18n";

const s = t.student.task;

export default function TaskDetailPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["studentTask", id], queryFn: () => api.getStudentTask(id) });
  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;
  const hw = data.homework;
  const problems = hw.approved_answer_key?.problems ?? [];
  const canSubmit = data.state === "new" || data.state === "overdue";

  return (
    <Page className="mx-auto max-w-3xl space-y-4 pb-24">
      <Link to="/student/tasks" className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
        <ChevronLeft className="size-4" /> {t.student.tasks.title}
      </Link>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="primary">{t.wizard.types[hw.kind].title}</Badge>
          {hw.allow_resubmission && <Badge icon={<RotateCcw className="size-3" />}>{s.allowResubmit}</Badge>}
        </div>
        <h1 className="mt-2 font-display text-2xl font-bold md:text-3xl">{hw.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Countdown iso={hw.deadline} />
          {hw.deadline && <span className="text-sm text-muted">{dateTime(hw.deadline)}</span>}
        </div>
      </div>

      <Card className="flex items-start gap-3 p-4">
        <Avatar name={hw.teacher_name ?? s.teacher} size={40} />
        <div>
          <p className="text-sm text-muted">{s.teacher} · {hw.teacher_name}</p>
          <p className="mt-0.5">{hw.description}</p>
        </div>
      </Card>

      {problems.length > 0 && (
        <Card className="p-5">
          <p className="mb-3 font-display font-semibold">{s.problemsTitle} · {problems.length}</p>
          <ol className="space-y-2">
            {problems.map((p) => (
              <li key={p.problem_number} className="flex gap-3 rounded-[14px] bg-surface-2 p-3">
                <span className="font-display font-bold text-primary-ink">{p.problem_number}.</span>
                <span className="whitespace-pre-line text-[15px]"><MathText text={p.problem_text} /></span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card className="p-5">
        <p className="mb-3 font-display font-semibold">{s.howTo}</p>
        <ol className="space-y-2">
          {s.howToSteps.map((st, i) => (
            <li key={st} className="flex items-center gap-3">
              <span className="grid size-8 place-items-center rounded-full bg-primary-soft font-display text-sm font-bold text-primary-ink">{i + 1}</span>
              {st}
            </li>
          ))}
        </ol>
      </Card>

      {canSubmit && (
        <div className="fixed inset-x-0 bottom-20 z-20 px-4 lg:bottom-6 lg:left-auto lg:right-8 lg:px-0">
          <Button variant="fire" size="lg" block className="mx-auto max-w-3xl shadow-soft-lg lg:w-auto" iconRight={<ArrowRight className="size-5" />} onClick={() => nav(`/student/submit/${hw.id}`)}>
            {s.submit}
          </Button>
        </div>
      )}
    </Page>
  );
}
