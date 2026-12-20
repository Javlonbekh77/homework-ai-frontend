import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, QrCode, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { qk, useClasses } from "@/data/hooks";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { Badge } from "@/design/ui/Badge";
import { Sparkline } from "@/design/ui/Sparkline";
import { Skeleton } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { CreateClassForm, ClassInvite } from "./CreateClassForm";
import { fmtScore, PageHeader, pct } from "../shared/bits";
import type { SchoolClass } from "@/data/types";
import { t } from "@/i18n";

const c = t.teacher.classes;

export default function ClassesPage() {
  const { data, isLoading, isError, refetch } = useClasses();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(sp.get("new") === "1");
  const [invite, setInvite] = useState<SchoolClass | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    if (sp.get("new") === "1") setOpen(true);
  }, [sp]);

  const total = data?.reduce((a, x) => a + x.student_count, 0) ?? 0;

  return (
    <Page>
      <PageHeader
        title={c.title}
        subtitle={data ? c.subtitle(data.length, total) : undefined}
        action={<Button icon={<Plus className="size-5" />} onClick={() => setOpen(true)}>{c.newClass}</Button>}
      />
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-[20px]" />)}</div>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <div className="card"><EmptyState title={c.empty} action={c.newClass} onAction={() => setOpen(true)} /></div>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((cls) => (
            <StaggerItem key={cls.id}>
              <div className="card group relative flex h-full flex-col p-5 transition-shadow hover:shadow-soft-lg">
                <Link to={`/teacher/classes/${cls.id}`} className="absolute inset-0 rounded-[20px]" aria-label={cls.name} />
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-display text-3xl font-bold">{cls.name}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><Users className="size-4" /> {t.common.students(cls.student_count)} · {cls.subject}</p>
                  </div>
                  <Button size="icon" variant="ghost" className="relative z-10" aria-label={c.invite} onClick={() => setInvite(cls)}>
                    <QrCode className="size-5" />
                  </Button>
                </div>
                {cls.trend.length > 1 ? (
                  <div className="mt-5 flex items-end justify-between gap-3">
                    <div className="flex gap-5">
                      <div>
                        <p className="font-display text-xl font-bold tnum">{fmtScore(cls.avg_score)}</p>
                        <p className="text-xs text-muted">{c.avg}</p>
                      </div>
                      <div>
                        <p className="font-display text-xl font-bold tnum">{pct(cls.submission_rate)}</p>
                        <p className="text-xs text-muted">{c.rate}</p>
                      </div>
                    </div>
                    <Sparkline data={cls.trend} width={110} height={40} color={cls.trend.at(-1)! >= cls.trend[0] ? "var(--success)" : "var(--ember)"} />
                  </div>
                ) : (
                  <div className="mt-5"><Badge tone="primary">{t.ui.new}</Badge></div>
                )}
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            if (sp.get("new")) setSp({}, { replace: true });
            void qc.invalidateQueries({ queryKey: qk.classes });
          }
        }}
        title={c.newClass}
        description={t.onboarding.classBody}
        size="sm"
      >
        <div className="pb-4"><CreateClassForm /></div>
      </Dialog>
      <Dialog open={!!invite} onOpenChange={(v) => !v && setInvite(null)} title={`${invite?.name ?? ""} · ${c.invite}`} size="sm">
        <div className="pb-4">{invite && <ClassInvite cls={invite} />}</div>
      </Dialog>
    </Page>
  );
}
