import { useNavigate, Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, ClipboardCheck, FilePlus2, Inbox, NotebookPen, Printer, Repeat2, TrendingUp, UsersRound, CheckCheck, FileCheck2 } from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis, Tooltip as RTooltip } from "recharts";
import { useDashboard } from "@/data/hooks";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Avatar } from "@/design/ui/Avatar";
import { Badge } from "@/design/ui/Badge";
import { CountUp } from "@/design/ui/CountUp";
import { ProgressBar, ProgressRing } from "@/design/ui/Progress";
import { Sparkline } from "@/design/ui/Sparkline";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { FlameIcon } from "@/design/Uchqun";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { minutesAgo } from "@/features/notifications/NotificationBell";
import { dayPart, daysUntil, fmtScore, JobCard, longDate, SectionTitle } from "../shared/bits";
import type { ActivityItem } from "@/data/types";
import { t } from "@/i18n";

const d = t.teacher;

const activityIcon: Record<ActivityItem["kind"], typeof Inbox> = { submit: Inbox, checked: FileCheck2, join: UsersRound, review: CheckCheck };

export default function DashboardPage() {
  const { data, isLoading, isError, refetch } = useDashboard();
  const nav = useNavigate();

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const savedH = Math.floor(data.saved_minutes_week / 60);
  const savedM = data.saved_minutes_week % 60;
  const growth = Math.round((data.saved_minutes_week / data.saved_minutes_prev_week - 1) * 100);
  const usage = data.teacher.checks_used / data.teacher.checks_limit;

  const kpis = [
    { key: "checked", label: d.kpi.checked, value: <CountUp to={data.kpis.checked.value} />, trend: data.kpis.checked.trend, color: "var(--primary)" },
    { key: "avg", label: d.kpi.avg, value: <CountUp to={data.kpis.avg_score.value} decimals={1} format={(n) => fmtScore(n)} />, trend: data.kpis.avg_score.trend, color: "var(--success)" },
    { key: "rate", label: d.kpi.rate, value: <><CountUp to={Math.round(data.kpis.submission_rate.value * 100)} />%</>, trend: data.kpis.submission_rate.trend, color: "var(--info)" },
    { key: "review", label: d.kpi.review, value: <CountUp to={data.kpis.to_review.value} />, trend: data.kpis.to_review.trend, color: "var(--ember)", href: "/teacher/review" },
  ];

  return (
    <Page className="space-y-6">
      {/* Salomlashuv */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted">{longDate()}</p>
          <h1 className="mt-1 font-display text-2xl font-bold md:text-[28px]">{d.greeting(dayPart(), "Dilnoza")}</h1>
          <p className="mt-1.5 text-[15px] text-muted">{data.summary_line}</p>
        </div>
        <div className="hidden gap-2 md:flex">
          <Button variant="secondary" icon={<ClipboardCheck className="size-4" />} onClick={() => nav("/teacher/assign?type=test")}>{d.quick.test}</Button>
          <Button variant="fire" icon={<NotebookPen className="size-4" />} onClick={() => nav("/teacher/assign")}>{d.quick.assign}</Button>
        </div>
      </div>

      {/* Tejalgan vaqt + fon + tarif */}
      <div className="grid gap-4 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-[24px] bg-cta p-6 text-white shadow-[0_24px_48px_-24px_rgba(226,70,42,0.8)] lg:col-span-5"
        >
          <svg aria-hidden className="absolute -bottom-8 -right-6 h-48 w-48 opacity-25" viewBox="0 0 24 24">
            <path className="flicker" d="M12 2c1 3 4 4.5 5.5 7.5 1.6 3.2.8 7.2-2 9.3-1.1.8-2.3 1.2-3.5 1.2s-2.4-.4-3.5-1.2c-2.8-2.1-3.6-6-2-9.3.6-1.2 1.4-2 2.2-2.8.2 1.5 1 2.4 1.8 2.6-.6-2.6.4-5.3 1.5-7.3z" fill="#fff" />
          </svg>
          <p className="relative text-sm font-semibold text-white/90">{d.saved.title}</p>
          <p className="relative mt-2 font-display text-[42px] font-bold leading-none md:text-5xl">
            <CountUp to={savedH} /> <span className="text-2xl">soat</span> <CountUp to={savedM} /> <span className="text-2xl">daqiqa</span>
          </p>
          <p className="relative mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-semibold">
            <TrendingUp className="size-4" /> {d.saved.vsPrev(growth)}
          </p>
          <p className="relative mt-3 text-xs text-white/85">{d.saved.note}</p>
        </motion.div>

        <Card className="p-5 lg:col-span-4">
          <SectionTitle title={d.jobs.title} action={<Link to="/teacher/assign?type=control" className="text-sm font-semibold text-primary-ink hover:underline">+</Link>} />
          {data.jobs.length ? (
            <div className="space-y-3">
              {data.jobs.slice(0, 2).map((j) => <JobCard key={j.id} job={j} compact={data.jobs.length > 1} />)}
            </div>
          ) : (
            <EmptyState compact mood="sleepy" title={d.jobs.empty} />
          )}
        </Card>

        <Card className="flex flex-col p-5 lg:col-span-3">
          <SectionTitle title={d.usage.title} />
          <div className="flex flex-1 items-center gap-4 lg:flex-col lg:justify-center">
            <ProgressRing value={usage} size={112} stroke={12} tone={usage > 0.8 ? "ember" : "fire"} label={d.usage.of(data.teacher.checks_used, data.teacher.checks_limit)}>
              <span className="font-display text-xl font-bold tnum"><CountUp to={data.teacher.checks_used} /></span>
              <span className="-mt-2 block text-xs text-muted tnum">/ {data.teacher.checks_limit}</span>
            </ProgressRing>
            <div className="lg:text-center">
              <p className="text-sm text-muted">{d.usage.left(data.teacher.checks_limit - data.teacher.checks_used)}</p>
              <Link to="/teacher/profile#plan" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-ink hover:underline">
                {d.usage.upgrade} <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </div>
        </Card>
      </div>

      {/* KPI */}
      <Stagger className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {kpis.map((k) => {
          const inner = (
            <>
              <p className="text-sm font-medium text-muted">{k.label}</p>
              <div className="mt-3 flex items-end justify-between gap-2">
                <p className="font-display text-[28px] font-bold leading-none">{k.value}</p>
                <Sparkline data={k.trend} color={k.color} width={80} height={30} />
              </div>
              {k.href && <p className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-ember-ink">{d.kpi.reviewCta} <ArrowRight className="size-4" /></p>}
            </>
          );
          return (
            <StaggerItem key={k.key}>
              {k.href ? (
                <Link to={k.href} className="card block h-full p-4 ring-ember/30 transition-shadow hover:ring-2 md:p-5">{inner}</Link>
              ) : (
                <Card className="h-full p-4 md:p-5">{inner}</Card>
              )}
            </StaggerItem>
          );
        })}
      </Stagger>

      {/* Eʼtibor + qiyin mavzular */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-6">
          <SectionTitle title={d.attention.title} subtitle={d.attention.subtitle} />
          <Stagger as="ul" className="-mx-2 space-y-1">
            {data.attention.map((a) => (
              <StaggerItem as="li" key={a.student.id}>
                <Link to={`/teacher/students/${a.student.id}`} className="flex min-h-14 items-center gap-3 rounded-[14px] px-2 py-2 transition-colors hover:bg-surface-2">
                  <Avatar name={a.student.full_name} color={a.student.avatar_color} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{a.student.full_name}</p>
                    <p className="text-xs text-muted">{a.student.class_id.replace("c-", "").toUpperCase().replace(/^(\d)/, "$1-")} · {fmtScore(a.student.avg_score)}</p>
                  </div>
                  <Badge tone={a.tone}>{a.reason}</Badge>
                </Link>
              </StaggerItem>
            ))}
          </Stagger>
        </Card>

        <Card className="flex flex-col p-5 lg:col-span-6">
          <SectionTitle
            title={d.hardest.title}
            subtitle={d.hardest.subtitle}
            action={
              <Button size="sm" variant="soft" icon={<Repeat2 className="size-4" />} onClick={() => nav(`/teacher/assign?topic=${data.hardest_topics[0].topic_id}`)}>
                <span className="hidden sm:inline">{d.hardest.cta}</span>
              </Button>
            }
          />
          <div className="h-[230px] flex-1" role="img" aria-label={data.hardest_topics.map((h) => `${h.topic} ${h.mastery}%`).join(", ")}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hardest_topics} layout="vertical" margin={{ left: 0, right: 36, top: 4, bottom: 4 }} barCategoryGap={10}>
                <XAxis type="number" domain={[0, 100]} hide />
                <YAxis type="category" dataKey="topic" width={104} axisLine={false} tickLine={false} tick={{ fill: "var(--text)", fontSize: 13, fontWeight: 500 }} />
                <RTooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)" }} formatter={(v) => [`${String(v)}%`, ""]} separator="" />
                <Bar dataKey="mastery" radius={[8, 8, 8, 8]} label={{ position: "right", fill: "var(--text-muted)", fontSize: 12, formatter: (v: unknown) => `${String(v)}%` }} animationDuration={900}>
                  {data.hardest_topics.map((h) => (
                    <Cell key={h.topic_id} fill={h.mastery < 55 ? "var(--ember)" : h.mastery < 65 ? "var(--gold)" : "var(--info)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Muddatlar + faollik + tez amallar */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-5">
          <SectionTitle title={d.deadlines.title} subtitle={d.deadlines.subtitle} />
          {data.deadlines.length === 0 ? (
            <EmptyState compact title={d.deadlines.empty} />
          ) : (
            <ul className="space-y-3">
              {data.deadlines.map((h) => {
                const rate = (h.submitted_count ?? 0) / (h.assigned_count || 1);
                const days = daysUntil(h.deadline!);
                return (
                  <li key={h.id}>
                    <Link to={`/teacher/classes/${h.class_id}?tab=homeworks`} className="block rounded-[14px] p-2 -m-2 hover:bg-surface-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold">{h.title}</p>
                        <Badge tone={days <= 1 ? "ember" : "neutral"} size="sm">{t.common.daysLeft(days)}</Badge>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <span className="w-10 text-xs font-semibold text-muted">{h.target_class_name}</span>
                        <ProgressBar value={rate} tone={rate > 0.5 ? "success" : "gold"} height={6} label={d.deadlines.submitted(Math.round(rate * 100))} />
                        <span className="w-24 shrink-0 text-right text-xs text-muted tnum">{d.deadlines.submitted(Math.round(rate * 100))}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-5 lg:col-span-4">
          <SectionTitle title={d.activity.title} />
          <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-border">
            {data.activity.map((a) => {
              const Icon = activityIcon[a.kind];
              return (
                <li key={a.id} className="relative flex gap-3">
                  <span className="relative z-10 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 pt-1">
                    <p className="text-sm">{a.text}</p>
                    <p className="text-xs text-muted">{t.common.ago(minutesAgo(a.at))}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card className="p-5 lg:col-span-3">
          <SectionTitle title={d.quick.title} />
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: d.quick.assign, icon: NotebookPen, run: () => nav("/teacher/assign"), fire: true },
              { label: d.quick.test, icon: ClipboardCheck, run: () => nav("/teacher/assign?type=test") },
              { label: d.quick.cls, icon: FilePlus2, run: () => nav("/teacher/classes?new=1") },
              { label: d.quick.blank, icon: Printer, run: () => toast.success(d.quick.blankToast) },
            ].map((q) => (
              <motion.button
                key={q.label}
                type="button"
                whileTap={{ scale: 0.96 }}
                whileHover={{ y: -2 }}
                onClick={q.run}
                className={cn("flex min-h-24 flex-col items-start justify-between gap-2 rounded-[16px] p-3 text-left text-sm font-semibold", q.fire ? "bg-cta text-on-primary" : "bg-surface-2 hover:bg-surface-3")}
              >
                <q.icon className="size-5" />
                {q.label}
              </motion.button>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-[14px] bg-primary-soft/60 p-3 text-sm">
            <FlameIcon size={20} />
            <span className="text-muted"><kbd className="rounded border border-border bg-surface px-1 text-xs font-semibold text-text">Ctrl K</kbd> — {d.quick.cmdkHint}</span>
          </div>
        </Card>
      </div>
    </Page>
  );
}
