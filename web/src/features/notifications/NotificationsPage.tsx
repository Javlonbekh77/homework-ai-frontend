import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCheck } from "lucide-react";
import { api } from "@/data/api";
import { qk, useMarkAllRead, useNotifications } from "@/data/hooks";
import type { AppNotification, Role } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Tabs } from "@/design/ui/Tabs";
import { Skeleton } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { NotificationRow } from "./NotificationBell";
import { t } from "@/i18n";

/** Barcha rollar uchun umumiy bildirishnomalar sahifasi */
export default function NotificationsPage({ role }: { role: Role }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useNotifications(role);
  const markAll = useMarkAllRead(role);
  const [tab, setTab] = useState("all");
  const unread = data?.filter((n) => !n.read).length ?? 0;
  const list = (data ?? []).filter((n) => tab === "all" || !n.read);

  const open = async (n: AppNotification) => {
    nav(n.href);
    await api.markNotificationRead(n.id);
    void qc.invalidateQueries({ queryKey: qk.notifications(role) });
  };

  return (
    <Page className="mx-auto max-w-2xl">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto font-display text-2xl font-bold md:text-3xl">{t.notif.title}</h1>
        <Button variant="secondary" size="sm" icon={<CheckCheck className="size-4" />} disabled={!unread} loading={markAll.isPending} onClick={() => markAll.mutate()}>
          {t.notif.markAll}
        </Button>
      </div>
      <Tabs
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "all", label: t.notif.tabAll, count: data?.length },
          { value: "unread", label: t.notif.tabUnread, count: unread },
        ]}
      />
      <Card className="mt-4 p-2">
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-1">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : !list.length ? (
          <EmptyState mood="sleepy" title={t.notif.empty} />
        ) : (
          <Stagger as="ul" className="space-y-1">
            {list.map((n) => (
              <StaggerItem as="li" key={n.id}>
                <NotificationRow n={n} onOpen={open} />
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </Card>
    </Page>
  );
}
