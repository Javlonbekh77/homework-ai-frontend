import { useSearchParams } from "react-router-dom";
import { useStudentTasks } from "@/data/hooks";
import type { StudentTask } from "@/data/types";
import { Tabs } from "@/design/ui/Tabs";
import { Skeleton } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { TaskRow } from "../shared";
import { t } from "@/i18n";

const s = t.student.tasks;
const TABS: StudentTask["state"][] = ["new", "checking", "graded", "overdue"];

export default function TasksPage() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get("tab") as StudentTask["state"] | null) ?? "new";
  const { data, isLoading, isError, refetch } = useStudentTasks();
  const list = (data ?? []).filter((x) => x.state === tab);

  return (
    <Page className="mx-auto max-w-3xl">
      <h1 className="mb-5 font-display text-2xl font-bold md:text-3xl">{s.title}</h1>
      <div className="scrollbar-none -mx-4 overflow-x-auto px-4">
        <Tabs value={tab} onValueChange={(v) => setSp({ tab: v }, { replace: true })} items={TABS.map((k) => ({ value: k, label: s.tabs[k], count: data?.filter((x) => x.state === k).length }))} />
      </div>
      <div className="mt-5">
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[76px]" />)}</div>
        ) : !list.length ? (
          <EmptyState mood={tab === "overdue" ? "victory" : "sleepy"} title={s.empty[tab]} />
        ) : (
          <Stagger as="ul" className="space-y-3">
            {list.map((task) => (
              <StaggerItem as="li" key={task.homework.id}>
                <TaskRow task={task} />
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>
    </Page>
  );
}
