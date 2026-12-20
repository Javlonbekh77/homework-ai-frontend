import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { CalendarClock, Crown, MessageSquare, Plus, Send, TrendingDown, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { api } from "@/data/api";
import { Card } from "@/design/ui/Card";
import { Avatar } from "@/design/ui/Avatar";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Switch } from "@/design/ui/Field";
import { ProgressRing } from "@/design/ui/Progress";
import { Segmented } from "@/design/ui/Tabs";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { EmptyState, ErrorState } from "@/design/EmptyState";
import { FlameIcon, Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { useUi } from "@/app/store";
import { PaymentDialog } from "@/features/billing/PaymentDialog";
import { money, studentPlans } from "@/features/billing/plans";
import { minutesAgo } from "@/features/notifications/NotificationBell";
import { dateTime, fmtScore, SectionTitle } from "@/features/teacher/shared/bits";
import { Countdown } from "@/features/student/shared";
import { t } from "@/i18n";

const p = t.parent;
const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13 };

export default function ParentPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["parentChildren"], queryFn: api.getParentChildren });
  const [idx, setIdx] = useState("0");
  const [pay, setPay] = useState(false);
  const [paidIds, setPaidIds] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const tg = useUi((s) => s.pushPrefs.telegram ?? true);
  const setPref = useUi((s) => s.setPushPref);

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;
  if (!data.length) return <EmptyState title={p.addChild} action={p.addChild} onAction={() => nav("/onboarding/parent")} />;

  const c = data[Number(idx)] ?? data[0];
  const plus = c.plan === "plus" || paidIds.includes(c.student.id);
  const first = c.student.full_name.split(" ")[0];
  const rate = c.weekly.submitted / (c.weekly.assigned || 1);
  const plusPlan = studentPlans.find((x) => x.id === "plus")!;

  return (
    <Page className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-[240px] flex-1 items-center gap-3">
          <Uchqun mood="happy" size={56} />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold md:text-2xl">{p.greeting("Gulnora opa")}</h1>
            <p className="text-sm text-muted md:text-base">{p.subtitle}</p>
          </div>
        </div>
        <Link to="/onboarding/parent" className="w-full sm:w-auto"><Button variant="secondary" size="sm" block icon={<Plus className="size-4" />}>{p.addChild}</Button></Link>
      </div>

      {data.length > 1 && (
        <Segmented
          label={p.children}
          value={idx}
          onChange={setIdx}
          options={data.map((ch, i) => ({ value: String(i), label: <span className="flex items-center gap-2"><Avatar name={ch.student.full_name} color={ch.student.avatar_color} size={24} />{ch.student.full_name.split(" ")[0]}</span> }))}
        />
      )}

      <motion.div key={c.student.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <Card className="p-5 md:p-6">
          <div className="flex flex-wrap items-center gap-5">
            <ProgressRing value={rate} size={104} stroke={10} tone="fire">
              <span className="font-display text-xl font-bold tnum">{c.weekly.submitted}/{c.weekly.assigned}</span>
            </ProgressRing>
            <div className="min-w-[200px] flex-1">
              <p className="text-sm font-semibold text-muted">{p.weekly} · {c.student.full_name} · {c.class_name}</p>
              <p className="mt-1 font-display text-xl font-bold">{p.submitted(c.weekly.submitted, c.weekly.assigned)}</p>
              <p className="mt-1 text-[15px]">{c.weekly.note}</p>
            </div>
            <dl className="flex gap-3">
              <div className="rounded-[16px] bg-surface-2 px-4 py-3 text-center">
                <dt className="text-xs text-muted">{p.avg}</dt>
                <dd className="font-display text-2xl font-bold tnum">{fmtScore(c.weekly.avg)}</dd>
              </div>
              <div className="rounded-[16px] bg-surface-2 px-4 py-3 text-center">
                <dt className="text-xs text-muted">{p.streak}</dt>
                <dd className="flex items-center justify-center gap-1 font-display text-2xl font-bold tnum"><FlameIcon size={20} lit={c.student.streak > 0} />{c.student.streak}</dd>
              </div>
            </dl>
          </div>
        </Card>

        <div className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
          <Card className="p-5">
            <SectionTitle title={p.chart} />
            <div className="h-48" role="img" aria-label={c.grade_history.map((g) => g.score).join(", ")}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={c.grade_history} margin={{ left: -24, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="pg" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="week" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[2, 5]} ticks={[2, 3, 4, 5]} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <RTooltip contentStyle={tooltipStyle} formatter={(v) => [fmtScore(Number(v)), t.common.score]} />
                  <Area type="monotone" dataKey="score" stroke="var(--primary)" strokeWidth={2.5} fill="url(#pg)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="space-y-4 p-5">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-success-ink"><TrendingUp className="size-4" />{p.strong}</p>
              <div className="flex flex-wrap gap-1.5">{c.strong_topics.map((x) => <Badge key={x} tone="success">{x}</Badge>)}</div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ember-ink"><TrendingDown className="size-4" />{p.weak}</p>
              <div className="flex flex-wrap gap-1.5">{c.weak_topics.map((x) => <Badge key={x} tone="ember">{x}</Badge>)}</div>
            </div>
          </Card>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Card className="p-5">
            <SectionTitle title={p.deadlines} />
            {c.upcoming.length === 0 ? (
              <EmptyState compact mood="sleepy" title={p.noDeadlines} />
            ) : (
              <ul className="space-y-2">
                {[...c.upcoming].sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? "")).map((h) => (
                  <li key={h.id} className="flex items-center gap-3 rounded-[14px] bg-surface-2 p-3">
                    <CalendarClock className="size-5 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{h.title}</p>
                      <p className="text-xs text-muted">{h.deadline && dateTime(h.deadline)}</p>
                    </div>
                    <Countdown iso={h.deadline} className="hidden !text-xs sm:inline-flex" />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <SectionTitle title={p.messages} />
            {c.teacher_messages.length === 0 ? (
              <EmptyState compact mood="sleepy" title={p.noMessages} />
            ) : (
              <ul className="space-y-3">
                {c.teacher_messages.map((m) => (
                  <li key={m.id} className="flex gap-3">
                    <Avatar name={m.from} size={36} />
                    <div className="min-w-0 flex-1 rounded-[16px] rounded-tl-[6px] bg-surface-2 p-3">
                      <p className="text-xs text-muted">{m.from} · {t.common.ago(minutesAgo(m.at))}</p>
                      <p className="mt-0.5 text-[15px]">{m.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="mt-3 flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!reply.trim()) return;
                setReply("");
                toast.success(p.replySent);
              }}
            >
              <input aria-label={p.replyPh} placeholder={p.replyPh} value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 min-w-0 flex-1 rounded-[14px] border border-border bg-surface px-3.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/25" />
              <Button type="submit" size="icon" aria-label={p.reply} disabled={!reply.trim()}><MessageSquare className="size-5" /></Button>
            </form>
          </Card>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Card className="p-5">
            <SectionTitle title={p.plan} />
            <div className="flex items-start gap-3">
              <span className={`grid size-11 shrink-0 place-items-center rounded-[12px] ${plus ? "bg-primary-soft text-primary-ink" : "bg-surface-2 text-muted"}`}><Crown className="size-5" /></span>
              <p className="flex-1 text-[15px]">{plus ? p.planPlus : p.planFree}</p>
            </div>
            {!plus && (
              <Button className="mt-4" block variant="fire" onClick={() => setPay(true)}>
                {p.pay} · {money(plusPlan.monthly)} soʻm
              </Button>
            )}
          </Card>
          <Card className="p-5">
            <Switch checked={tg} onChange={(v) => setPref("telegram", v)} label={p.telegram} description={p.telegramBody} />
            <Button className="mt-3" variant="secondary" icon={<Send className="size-4" />} onClick={() => toast.success(p.reportSent)}>{p.sendNow}</Button>
          </Card>
        </div>
      </motion.div>

      <PaymentDialog
        open={pay}
        onOpenChange={setPay}
        planName={`${plusPlan.name} · ${first}`}
        amount={plusPlan.monthly}
        onSuccess={() => {
          setPaidIds((x) => [...x, c.student.id]);
          toast.success(p.paid);
          void qc.invalidateQueries({ queryKey: ["parentChildren"] });
        }}
      />
    </Page>
  );
}
