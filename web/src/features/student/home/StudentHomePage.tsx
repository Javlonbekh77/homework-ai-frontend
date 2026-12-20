import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, Snowflake, Target, TrendingUp } from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis } from "recharts";
import { useStudentHome } from "@/data/hooks";
import { useUi } from "@/app/store";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { ProgressBar, ProgressRing } from "@/design/ui/Progress";
import { CountUp } from "@/design/ui/CountUp";
import { Tooltip } from "@/design/ui/Tooltip";
import { SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { Uchqun, FlameIcon } from "@/design/Uchqun";
import { BadgeArt } from "@/design/BadgeArt";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { ScorePill, SectionTitle, shortDate } from "@/features/teacher/shared/bits";
import { Countdown, kindIcon } from "../shared";
import { t } from "@/i18n";

const s = t.student;

export default function StudentHomePage() {
  const nav = useNavigate();
  const goal = useUi((x) => x.dailyGoal);
  const { data, isLoading, isError, refetch } = useStudentHome();
  const [frozen, setFrozen] = useState(false);
  const [line] = useState(() => Math.floor(Math.random() * s.mascotLines.length));

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const me = data.me;
  const first = me.full_name.split(" ")[0];
  const levelName = s.levels[me.level - 1];
  const nextName = s.levels[me.level] as string | undefined;
  const task = data.main_task;
  const TaskIcon = task ? kindIcon[task.homework.kind] : null;

  return (
    <Page className="space-y-5">
      {/* Salomlashish */}
      <div className="flex items-center gap-4">
        <Uchqun mood="happy" size={72} />
        <div className="relative rounded-[18px] rounded-bl-[6px] bg-surface px-4 py-3 shadow-soft">
          <h1 className="font-display text-xl font-bold md:text-2xl">{s.greeting(first)}</h1>
          <p className="text-muted">{s.mascotLines[line]}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* Streak */}
        <Card className="relative overflow-hidden p-5 xl:col-span-4">
          <div aria-hidden className="absolute -right-10 -top-10 size-40 rounded-full bg-primary/15 blur-2xl" />
          <div className="relative flex items-center gap-4">
            <motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 2.4, repeat: Infinity }}>
              <FlameIcon size={64} lit />
            </motion.div>
            <div>
              <p className="font-display text-4xl font-bold tnum"><CountUp to={me.streak} /></p>
              <p className="text-muted">{s.streakDays}</p>
            </div>
          </div>
          <div className="relative mt-4 flex gap-1.5" aria-label={s.streak(me.streak)}>
            {data.week_activity.map((d, i) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <span className={`grid size-8 place-items-center rounded-full ${d.minutes > 0 ? "bg-fire text-white" : "bg-surface-3"}`}>
                  {d.minutes > 0 ? <FlameIcon size={16} lit className="brightness-200" /> : null}
                </span>
                <span className={`text-[11px] font-semibold ${i === 6 ? "text-primary-ink" : "text-muted"}`}>{d.day}</span>
              </div>
            ))}
          </div>
          <Tooltip content={s.freezeBody}>
            <Button
              size="sm"
              variant={frozen ? "success" : "secondary"}
              className="relative mt-4"
              icon={<Snowflake className="size-4" />}
              disabled={frozen || !me.freeze_available}
              onClick={() => {
                setFrozen(true);
                toast.success(s.freezeUsed);
              }}
            >
              {s.freeze}
            </Button>
          </Tooltip>
        </Card>

        {/* Asosiy vazifa */}
        <Card className="flex flex-col p-5 md:col-span-2 xl:col-span-8">
          <SectionTitle title={s.mainTask} />
          {task && TaskIcon ? (
            <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:items-center">
              <span className="grid size-16 shrink-0 place-items-center rounded-[18px] bg-primary-soft text-primary-ink"><TaskIcon className="size-8" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold">{task.homework.title}</p>
                <p className="text-sm text-muted">{task.homework.teacher_name} · {s.problems(task.homework.approved_answer_key?.problems.length ?? 6)}</p>
                <Countdown iso={task.homework.deadline} className="mt-2" />
              </div>
              <Button variant="fire" size="lg" iconRight={<ArrowRight className="size-5" />} onClick={() => nav(`/student/submit/${task.homework.id}`)} className="pulse-fire">
                {s.submitNow}
              </Button>
            </div>
          ) : (
            <div className="flex flex-1 items-center gap-4">
              <Uchqun mood="sleepy" size={64} />
              <p className="text-muted">{s.noTask}</p>
            </div>
          )}
        </Card>

        {/* Daraja */}
        <Card className="p-5 xl:col-span-4">
          <div className="flex items-center justify-between">
            <p className="font-display font-semibold">{s.level(levelName)}</p>
            <Badge tone="primary" className="tnum">{me.xp} XP</Badge>
          </div>
          <div className="mt-4"><ProgressBar value={me.level_progress} tone="fire" height={12} label={s.level(levelName)} /></div>
          <p className="mt-2 text-sm text-muted">{nextName ? s.toNext(me.next_level_xp - me.xp, nextName) : s.maxLevel}</p>
          <div className="mt-4 flex justify-between">
            {s.levels.map((l, i) => (
              <span key={l} className={`text-[11px] font-semibold ${i < me.level ? "text-primary-ink" : "text-muted"}`}>{l}</span>
            ))}
          </div>
        </Card>

        {/* Bugungi maqsad */}
        <Card className="flex items-center gap-5 p-5 xl:col-span-4">
          <ProgressRing value={Math.min(1, data.today_minutes / goal)} size={96} stroke={10} tone="fire">
            <span className="font-display text-xl font-bold tnum">{data.today_minutes}</span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="font-display font-semibold">{s.today}</p>
            <p className="text-sm text-muted tnum">{s.goalOf(data.today_minutes, goal)}</p>
            <p className="mt-2 flex items-center gap-1 text-sm font-semibold text-success-ink"><TrendingUp className="size-4" />{s.growth(data.growth_percent)}</p>
          </div>
        </Card>

        {/* Xatolar */}
        <Card className="relative overflow-hidden p-5 md:col-span-2 xl:col-span-4">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-ember-soft text-ember-ink"><Target className="size-5" /></span>
            <div>
              <p className="font-display font-semibold">{s.mistakes(data.mistakes_count, data.mistakes_topic)}</p>
              <p className="text-sm text-muted">{s.mistakesBody}</p>
            </div>
          </div>
          <Button className="mt-4" block variant="soft" onClick={() => nav("/student/practice?mode=mistakes")}>{s.mistakesCta}</Button>
        </Card>

        {/* Oxirgi natijalar */}
        <Card className="p-5 md:col-span-1 xl:col-span-6">
          <SectionTitle title={s.recent} action={<Link to="/student/tasks?tab=graded" className="text-sm font-semibold text-primary-ink">{s.allBadges}</Link>} />
          <ul className="-mx-2 space-y-1">
            {data.recent_results.map((r) => (
              <li key={r.id}>
                <Link to={`/student/results/${r.id}`} className="flex min-h-14 items-center gap-3 rounded-[14px] px-2 py-2 hover:bg-surface-2">
                  <ScorePill score={r.score} className="!size-10 justify-center !p-0 font-display !text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.homework_title}</span>
                    <span className="block text-xs text-muted">{shortDate(r.submitted_at)} · {s.result.correct(r.correct_count, r.total_problems)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        {/* Hafta faolligi */}
        <Card className="p-5 md:col-span-1 xl:col-span-6">
          <SectionTitle title={s.week} />
          <div className="h-36" role="img" aria-label={data.week_activity.map((d) => `${d.day}: ${d.minutes}`).join(", ")}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.week_activity} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fill: "var(--text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Bar dataKey="minutes" radius={[8, 8, 8, 8]} animationDuration={800}>
                  {data.week_activity.map((d) => (
                    <Cell key={d.day} fill={d.minutes >= goal ? "var(--primary)" : "var(--surface-3)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Nishonlar */}
      <Card className="p-5">
        <SectionTitle title={s.badges} action={<Link to="/student/profile#badges" className="text-sm font-semibold text-primary-ink">{s.allBadges}</Link>} />
        <Stagger className="scrollbar-none -mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
          {data.badges.slice(0, 10).map((b) => (
            <StaggerItem key={b.id} className="flex w-20 shrink-0 flex-col items-center text-center">
              <BadgeArt id={b.id} earned={b.earned} size={64} />
              <span className={`mt-1.5 line-clamp-2 text-[11px] font-semibold leading-tight ${b.earned ? "" : "text-muted"}`}>{b.name}</span>
            </StaggerItem>
          ))}
        </Stagger>
      </Card>
    </Page>
  );
}
