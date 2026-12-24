import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Sparkles, Target } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { useStudentProfile, useTopicName } from "@/data/hooks";
import type { TopicId } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Avatar } from "@/design/ui/Avatar";
import { Button } from "@/design/ui/Button";
import { ProgressBar } from "@/design/ui/Progress";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { FlameIcon } from "@/design/Uchqun";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { minutesAgo } from "@/features/notifications/NotificationBell";
import { fmtScore, ScorePill, SectionTitle, shortDate, StatusChip } from "../shared/bits";
import { IndividualTaskDialog } from "./IndividualTaskDialog";
import { SubmissionDialog } from "./SubmissionDialog";
import { t } from "@/i18n";

const s = t.teacher.student;
const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13 };

export default function StudentProfilePage() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useStudentProfile(id);
  const topicName = useTopicName();
  const [taskTopic, setTaskTopic] = useState<TopicId | null>(null);
  // Tor ekranda mavzu nomlari sigʻishi uchun radar kichikroq chiziladi
  const narrow = window.matchMedia("(max-width: 479px)").matches;
  const [subId, setSubId] = useState<string | null>(null);

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const st = data.student;
  const radar = (Object.keys(st.mastery) as TopicId[]).map((k) => ({ topic: topicName(k) || k, student: st.mastery[k], cls: data.class_avg_mastery[k] }));

  return (
    <Page className="space-y-5">
      <Link to={`/teacher/classes/${st.class_id}`} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
        <ChevronLeft className="size-4" /> {s.back} · {data.class_name}
      </Link>

      {/* Sarlavha */}
      <Card className="flex flex-wrap items-center gap-5 p-5 md:p-6">
        <Avatar name={st.full_name} color={st.avatar_color} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold">{st.full_name}</h1>
            <StatusChip status={st.status} />
          </div>
          <p className="mt-1 text-muted">{data.class_name} · {t.common.ago(minutesAgo(st.last_active))}</p>
        </div>
        <dl className="grid w-full grid-cols-3 gap-3 sm:w-auto">
          <div className="rounded-[16px] bg-surface-2 px-4 py-3 text-center">
            <dt className="text-xs text-muted">{s.avg}</dt>
            <dd className="font-display text-2xl font-bold tnum">{fmtScore(st.avg_score)}</dd>
          </div>
          <div className="rounded-[16px] bg-surface-2 px-4 py-3 text-center">
            <dt className="text-xs text-muted">{s.streak}</dt>
            <dd className="flex items-center justify-center gap-1 font-display text-2xl font-bold tnum"><FlameIcon size={20} lit={st.streak > 0} />{st.streak}</dd>
          </div>
          <div className="rounded-[16px] bg-surface-2 px-4 py-3 text-center">
            <dt className="text-xs text-muted">XP</dt>
            <dd className="font-display text-2xl font-bold tnum">{st.xp}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle title={s.radarTitle} />
          <div className="h-[320px]" role="img" aria-label={radar.map((r) => `${r.topic}: ${r.student}%`).join(", ")}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radar} outerRadius={narrow ? "54%" : "72%"}>
                <PolarGrid stroke="var(--border)" />
                <PolarAngleAxis dataKey="topic" tick={{ fill: "var(--text)", fontSize: 12, fontWeight: 500 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar name={s.radarClass} dataKey="cls" stroke="var(--info)" fill="var(--info)" fillOpacity={0.08} strokeDasharray="4 4" animationDuration={800} />
                <Radar name={s.radarStudent} dataKey="student" stroke="var(--primary)" strokeWidth={2.5} fill="var(--primary)" fillOpacity={0.25} animationDuration={1000} dot={{ r: 3, fill: "var(--primary)" }} />
                <RTooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${String(v)}%`, String(n)]} />
                <Legend wrapperStyle={{ fontSize: 13 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <SectionTitle title={s.historyTitle} />
            <div className="h-[180px]" role="img" aria-label={data.grade_history.map((g) => g.score).join(", ")}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.grade_history} margin={{ left: -24, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="gh" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="week" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[2, 5]} ticks={[2, 3, 4, 5]} tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <RTooltip contentStyle={tooltipStyle} formatter={(v) => [fmtScore(Number(v)), t.common.score]} />
                  <Area type="monotone" dataKey="score" stroke="var(--primary)" strokeWidth={2.5} fill="url(#gh)" animationDuration={1000} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="relative overflow-hidden p-5">
            <div aria-hidden className="absolute -right-8 -top-8 size-32 rounded-full bg-primary/10 glow" />
            <SectionTitle title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-primary" />{s.summaryTitle}</span>} subtitle={s.summaryBy} />
            <p className="relative text-[15px] leading-relaxed">{data.ai_summary}</p>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle title={s.weakTitle} />
          <Stagger as="ul" className="space-y-3">
            {data.weak_topics.map((tp) => (
              <StaggerItem as="li" key={tp} className="flex flex-wrap items-center gap-3 rounded-[16px] border border-border p-3.5">
                <div className="min-w-[140px] flex-1">
                  <p className="font-semibold">{topicName(tp)}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <ProgressBar value={st.mastery[tp] / 100} tone={st.mastery[tp] < 55 ? "ember" : "gold"} height={6} label={s.mastery(st.mastery[tp])} />
                    <span className="w-10 text-right text-xs font-semibold text-muted tnum">{st.mastery[tp]}%</span>
                  </div>
                </div>
                <motion.div whileHover={{ scale: 1.02 }}>
                  <Button variant="fire" size="sm" icon={<Target className="size-4" />} onClick={() => setTaskTopic(tp)}>
                    {s.giveTask}
                  </Button>
                </motion.div>
              </StaggerItem>
            ))}
          </Stagger>
        </Card>

        <Card className="p-5">
          <SectionTitle title={s.subsTitle} />
          {data.submissions.length === 0 ? (
            <EmptyState compact title={s.noSubs} />
          ) : (
            <ul className="-mx-2 space-y-1">
              {data.submissions.map((sub) => (
                <li key={sub.id}>
                  <button type="button" onClick={() => setSubId(sub.id)} className="flex min-h-14 w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left hover:bg-surface-2">
                    <ScorePill score={sub.score} className="!size-10 justify-center !p-0 font-display !text-base" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{sub.homework_title}</p>
                      <p className="text-xs text-muted tnum">{shortDate(sub.submitted_at)} · {sub.correct_count}/{sub.total_problems} ✓</p>
                    </div>
                    <ChevronRight className="size-5 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <IndividualTaskDialog student={st} topic={taskTopic} open={!!taskTopic} onOpenChange={(v) => !v && setTaskTopic(null)} />
      <SubmissionDialog id={subId} onOpenChange={(v) => !v && setSubId(null)} />
    </Page>
  );
}
