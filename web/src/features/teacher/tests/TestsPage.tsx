import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, ClipboardList, Plus, ScanLine } from "lucide-react";
import { useOmrTests } from "@/data/hooks";
import { Card } from "@/design/ui/Card";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Skeleton } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { keysComplete, missingKeyCount, optionLetters } from "@/features/omr-sheet/blanks";
import { PageHeader, shortDate } from "../shared/bits";
import { t } from "@/i18n";

const s = t.sheets;

export default function TestsPage() {
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useOmrTests();
  return (
    <Page>
      <PageHeader
        title={s.title}
        subtitle={s.subtitle}
        action={<Button variant="fire" icon={<Plus className="size-4" />} onClick={() => nav("/teacher/tests/new")}>{s.create}</Button>}
      />
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-[var(--radius-card)]" />)}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={s.empty} action={s.create} onAction={() => nav("/teacher/tests/new")} />
      ) : (
        <Stagger className="grid gap-3 md:grid-cols-2">
          {data.map((test) => {
            const ready = keysComplete(test);
            return (
              <StaggerItem key={test.id}>
                <Link to={`/teacher/tests/${test.id}`} className="block rounded-[var(--radius-card)] focus-visible:outline-2">
                  <Card className="flex h-full items-start gap-4 p-5 transition-colors hover:bg-surface-2/60">
                    <div className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-info-soft text-info-ink">
                      <ClipboardList className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-lg font-bold">{test.title}</div>
                      <div className="mt-0.5 text-sm text-muted">
                        {test.class_name} · {test.subject} · {shortDate(test.updated_at)}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Badge size="sm">{s.meta(test.questions, optionLetters(test.options))}</Badge>
                        <Badge size="sm">{s.variantsCount(test.variants)}</Badge>
                        <Badge size="sm">{test.id_mode === "named" ? s.named : s.shared}</Badge>
                        <Badge size="sm" tone={ready ? "success" : "gold"}>{ready ? s.keyReady : s.keyMissing(missingKeyCount(test))}</Badge>
                      </div>
                    </div>
                    <ChevronRight className="mt-3 size-5 shrink-0 text-muted" aria-hidden />
                  </Card>
                </Link>
                <Button
                  variant="fire"
                  block
                  className="mt-2"
                  icon={<ScanLine className="size-4" />}
                  onClick={() => nav(`/teacher/tests/${test.id}/scan`)}
                >
                  {t.scan.open}
                </Button>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
    </Page>
  );
}
