import * as Pop from "@radix-ui/react-popover";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CheckCheck, ClipboardCheck, FileCheck2, Flame, Gauge, Inbox, Medal, NotebookPen, Sparkles, TimerOff } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/data/api";
import { qk, useMarkAllRead, useNotifications } from "@/data/hooks";
import type { AppNotification, NotificationKind, Role } from "@/data/types";
import { Button } from "@/design/ui/Button";
import { Skeleton } from "@/design/ui/Skeleton";
import { EmptyState } from "@/design/EmptyState";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

export const kindStyle: Record<NotificationKind, { icon: typeof Bell; tone: string }> = {
  checked: { icon: FileCheck2, tone: "bg-success-soft text-success-ink" },
  review: { icon: ClipboardCheck, tone: "bg-gold-soft text-gold-ink" },
  submitted: { icon: Inbox, tone: "bg-info-soft text-info-ink" },
  limit: { icon: Gauge, tone: "bg-ember-soft text-ember-ink" },
  new_task: { icon: NotebookPen, tone: "bg-primary-soft text-primary-ink" },
  result: { icon: Sparkles, tone: "bg-success-soft text-success-ink" },
  streak: { icon: Flame, tone: "bg-ember-soft text-ember-ink" },
  badge: { icon: Medal, tone: "bg-gold-soft text-gold-ink" },
  report: { icon: FileCheck2, tone: "bg-info-soft text-info-ink" },
  overdue: { icon: TimerOff, tone: "bg-ember-soft text-ember-ink" },
};

export function minutesAgo(isoStr: string) {
  return Math.max(0, Math.round((Date.now() - new Date(isoStr).getTime()) / 60_000));
}

export function NotificationRow({ n, onOpen }: { n: AppNotification; onOpen: (n: AppNotification) => void }) {
  const st = kindStyle[n.kind];
  const Icon = st.icon;
  return (
    <button type="button" onClick={() => onOpen(n)} className={cn("flex w-full gap-3 rounded-[14px] p-3 text-left transition-colors hover:bg-surface-2", !n.read && "bg-primary-soft/35")}>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", st.tone)}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold leading-snug">{n.title}</span>
          {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
        </span>
        <span className="mt-0.5 block text-sm text-muted">{n.body}</span>
        <span className="mt-1 block text-xs text-muted">{t.common.ago(minutesAgo(n.at))}</span>
      </span>
    </button>
  );
}

export function NotificationBell({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useNotifications(role);
  const markAll = useMarkAllRead(role);
  const unread = data?.filter((n) => !n.read).length ?? 0;

  const openOne = async (n: AppNotification) => {
    setOpen(false);
    nav(n.href);
    await api.markNotificationRead(n.id);
    void qc.invalidateQueries({ queryKey: qk.notifications(role) });
  };

  return (
    <Pop.Root open={open} onOpenChange={setOpen}>
      <Pop.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={`${t.notif.title}${unread ? `, ${t.notif.unread(unread)}` : ""}`} className="relative">
          <motion.span key={unread} animate={unread ? { rotate: [0, -14, 12, -8, 0] } : undefined} transition={{ duration: 0.5 }}>
            <Bell className="size-5" />
          </motion.span>
          <AnimatePresence>
            {unread > 0 && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                className="absolute right-1.5 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-bold text-white ring-2 ring-bg tnum"
              >
                {unread}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </Pop.Trigger>
      <Pop.Portal>
        <Pop.Content align="end" sideOffset={8} collisionPadding={12} className="z-[60] flex max-h-[min(560px,80dvh)] w-[min(400px,calc(100vw-24px))] flex-col rounded-[20px] border border-border bg-surface shadow-soft-lg data-[state=open]:animate-[fadeIn_140ms_ease-out]">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <p className="font-display text-[15px] font-semibold">{t.notif.title}</p>
              <p className="text-xs text-muted">{unread ? t.notif.unread(unread) : t.notif.allRead}</p>
            </div>
            <Button size="sm" variant="ghost" disabled={!unread} loading={markAll.isPending} icon={<CheckCheck className="size-4" />} onClick={() => markAll.mutate()} aria-label={t.notif.markAll}>
              <span className="hidden sm:inline">{t.notif.markAll}</span>
            </Button>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)
            ) : !data?.length ? (
              <EmptyState compact mood="sleepy" title={t.notif.empty} />
            ) : (
              data.map((n) => <NotificationRow key={n.id} n={n} onOpen={openOne} />)
            )}
          </div>
          <div className="border-t border-border p-2">
            <Button block variant="ghost" onClick={() => { setOpen(false); nav(`/${role}/notifications`); }}>
              {t.notif.all}
            </Button>
          </div>
        </Pop.Content>
      </Pop.Portal>
    </Pop.Root>
  );
}
