import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Copy, Crown, EyeOff, LogOut } from "lucide-react";
import { api } from "@/data/api";
import { useStudentHome } from "@/data/hooks";
import { useUi, type ThemeMode } from "@/app/store";
import type { BadgeDef } from "@/data/types";
import { Card } from "@/design/ui/Card";
import { Avatar } from "@/design/ui/Avatar";
import { Button } from "@/design/ui/Button";
import { Badge, Chip } from "@/design/ui/Badge";
import { Dialog } from "@/design/ui/Dialog";
import { Switch } from "@/design/ui/Field";
import { ProgressBar } from "@/design/ui/Progress";
import { Segmented } from "@/design/ui/Tabs";
import { Skeleton, SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { BadgeArt } from "@/design/BadgeArt";
import { FlameIcon } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { fmtScore, SectionTitle, shortDate } from "@/features/teacher/shared/bits";
import { DEMO } from "@/data/demo";
import { t } from "@/i18n";

const p = t.student.profile;

export default function StudentProfilePage() {
  const nav = useNavigate();
  const loc = useLocation();
  const ui = useUi();
  const { data, isLoading, isError, refetch } = useStudentHome();
  const { data: board } = useQuery({ queryKey: ["leaderboard"], queryFn: api.getLeaderboard });
  const { data: PARENT_CODE = "…" } = useQuery({ queryKey: ["parentCode"], queryFn: api.getParentCode });
  const [badge, setBadge] = useState<BadgeDef | null>(null);
  const [logout, setLogout] = useState(false);

  useEffect(() => {
    if (loc.hash && data) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [loc.hash, data]);

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;
  const me = data.me;
  const earned = data.badges.filter((b) => b.earned).length;
  const top = board?.slice(0, 10) ?? [];
  const mine = board?.find((r) => r.me);

  return (
    <Page className="mx-auto max-w-3xl space-y-5">
      <Card className="relative overflow-hidden p-5 md:p-6">
        <div aria-hidden className="absolute -right-12 -top-12 size-44 rounded-full bg-primary/15 glow" />
        <div className="relative flex flex-wrap items-center gap-4">
          <Avatar name={me.full_name} color={me.avatar_color} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold">{me.full_name}</h1>
            <p className="text-muted">{DEMO && "8-B · "}{t.student.level(t.student.levels[me.level - 1])}</p>
          </div>
          <Badge tone={me.plan === "plus" ? "primary" : "neutral"} icon={<Crown className="size-3" />}>{me.plan === "plus" ? "Plus" : "Bepul"}</Badge>
        </div>
        <div className="relative mt-5"><ProgressBar value={me.level_progress} tone="fire" height={10} label={t.student.level(t.student.levels[me.level - 1])} /></div>
        <dl className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { l: p.stats.xp, v: me.xp },
            { l: p.stats.streak, v: <span className="flex items-center justify-center gap-1"><FlameIcon size={20} />{me.streak}</span> },
            { l: p.stats.avg, v: fmtScore(me.avg_score) },
            { l: p.stats.badges, v: `${earned}/${data.badges.length}` },
          ].map((x) => (
            <div key={x.l} className="rounded-[16px] bg-surface-2 px-3 py-3 text-center">
              <dt className="text-xs text-muted">{x.l}</dt>
              <dd className="font-display text-xl font-bold tnum">{x.v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card id="badges" className="scroll-mt-24 p-5">
        <SectionTitle title={t.student.badges} subtitle={`${earned}/${data.badges.length}`} />
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {data.badges.map((b, i) => (
            <motion.li key={b.id} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }}>
              <button type="button" onClick={() => setBadge(b)} className="flex w-full flex-col items-center rounded-[16px] p-2 text-center hover:bg-surface-2">
                <BadgeArt id={b.id} earned={b.earned} size={64} />
                <span className={cn("mt-1.5 line-clamp-2 text-xs font-semibold leading-tight", !b.earned && "text-muted")}>{b.name}</span>
                {!b.earned && <span className="mt-1.5 w-12"><ProgressBar value={b.progress} height={4} label={p.badgeProgress(Math.round(b.progress * 100))} /></span>}
              </button>
            </motion.li>
          ))}
        </ul>
      </Card>

      <Card className="p-5">
        <SectionTitle title={p.leaderboard} subtitle={p.leaderboardHint} />
        {ui.hideLeaderboard ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-surface-2 p-4 text-muted"><EyeOff className="size-5" />{p.hidden}</div>
        ) : !board ? (
          <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : (
          <ol className="space-y-1">
            {top.map((r) => (
              <li key={r.student_id} className={cn("flex min-h-12 items-center gap-3 rounded-[12px] px-3", r.me && "bg-primary-soft/60 font-semibold")}>
                <span className={cn("w-7 text-center font-display font-bold tnum", r.rank <= 3 ? "text-primary-ink" : "text-muted")}>{r.rank}</span>
                <span className="flex-1 truncate">{r.me ? `${r.name} (${p.you})` : r.name}</span>
                <span className="text-sm font-semibold text-muted tnum">{r.xp} XP</span>
              </li>
            ))}
            {mine && mine.rank > 10 && (
              <>
                <li aria-hidden className="text-center text-muted">⋯</li>
                <li className="flex min-h-12 items-center gap-3 rounded-[12px] bg-primary-soft/60 px-3 font-semibold">
                  <span className="w-7 text-center font-display font-bold tnum">{mine.rank}</span>
                  <span className="flex-1">{p.you}</span>
                  <span className="text-sm tnum">{mine.xp} XP</span>
                </li>
              </>
            )}
          </ol>
        )}
        <div className="mt-3 border-t border-border pt-2">
          <Switch checked={ui.hideLeaderboard} onChange={ui.setHideLeaderboard} label={p.hideMe} />
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title={p.dailyGoal} />
        <div className="flex flex-wrap gap-2">
          {[5, 10, 15, 20, 30].map((m) => <Chip key={m} active={ui.dailyGoal === m} onClick={() => ui.setDailyGoal(m)}>{p.goalMin(m)}</Chip>)}
        </div>
      </Card>

      <Card className="p-5">
        <SectionTitle title={p.parent} subtitle={p.parentBody} />
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-[14px] border-2 border-dashed border-primary/50 bg-primary-soft/40 px-5 py-3 font-display text-2xl font-bold tracking-[0.2em]">{PARENT_CODE}</code>
          <Button
            variant="secondary"
            icon={<Copy className="size-4" />}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(PARENT_CODE);
              } catch {
                /* clipboard yoʻq boʻlsa ham xabar beramiz */
              }
              toast.success(p.copied);
            }}
          >
            {p.copy}
          </Button>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <SectionTitle title={p.settings} />
        <Segmented<ThemeMode>
          label={t.theme.label}
          value={ui.theme}
          onChange={ui.setTheme}
          options={[
            { value: "light", label: t.theme.light },
            { value: "dark", label: t.theme.dark },
            { value: "system", label: t.theme.system },
          ]}
        />
        <Switch checked={ui.sound} onChange={ui.setSound} label={t.student.practice.sound} />
        {me.plan !== "plus" && <Button block onClick={() => nav("/pricing?for=student&next=/student/profile")}>{p.upgrade}</Button>}
      </Card>

      <Button variant="danger" block icon={<LogOut className="size-4" />} onClick={() => setLogout(true)}>{p.logout}</Button>

      <Dialog open={!!badge} onOpenChange={(v) => !v && setBadge(null)} size="sm" title={badge?.name ?? ""} description={badge?.description}>
        {badge && (
          <div className="flex flex-col items-center pb-6 text-center">
            <motion.div initial={{ rotateY: 180, scale: 0.6 }} animate={{ rotateY: 0, scale: 1 }} transition={{ type: "spring", stiffness: 140, damping: 14 }}>
              <BadgeArt id={badge.id} earned={badge.earned} size={140} />
            </motion.div>
            {badge.earned && badge.earned_at ? (
              <p className="mt-4 font-semibold text-success-ink">{p.badgeEarned(shortDate(badge.earned_at))}</p>
            ) : (
              <div className="mt-4 w-48">
                <ProgressBar value={badge.progress} tone="fire" height={8} label={p.badgeProgress(Math.round(badge.progress * 100))} />
                <p className="mt-2 text-sm text-muted">{p.badgeProgress(Math.round(badge.progress * 100))}</p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={logout}
        onOpenChange={setLogout}
        size="sm"
        title={t.tprofile.logoutConfirm}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogout(false)}>{t.common.cancel}</Button>
            <Button variant="danger" onClick={() => { ui.signOut(); nav("/welcome"); }}>{p.logout}</Button>
          </>
        }
      />
    </Page>
  );
}
