import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { ArrowDownUp, ChevronLeft, Clock3, Lock, QrCode, Search, Send, Sparkles, UserPlus, Users } from "lucide-react";
import { useClassDetail, useTopics } from "@/data/hooks";
import { api } from "@/data/api";
import { Tabs, TabPanel } from "@/design/ui/Tabs";
import { Input } from "@/design/ui/Field";
import { Avatar } from "@/design/ui/Avatar";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Card } from "@/design/ui/Card";
import { Dialog } from "@/design/ui/Dialog";
import { Sparkline } from "@/design/ui/Sparkline";
import { Skeleton, SkeletonPage } from "@/design/ui/Skeleton";
import { ProgressBar } from "@/design/ui/Progress";
import { ErrorState, EmptyState } from "@/design/EmptyState";
import { Uchqun } from "@/design/Uchqun";
import { Page, Stagger, StaggerItem } from "@/design/motion";
import { cn } from "@/design/ui/cn";
import { useUi } from "@/app/store";
import { ClassInvite } from "./CreateClassForm";
import { ClassStats } from "./ClassStats";
import { AddStudentsDialog, MergeDialog, MergeNotices } from "./StudentDialogs";
import { TelegramGroupCard } from "@/features/telegram/TelegramGroupCard";
import { useClassGroups } from "@/features/telegram/classGroups";
import { TaskList } from "../tasks/TaskList";
import { useTasks } from "../tasks/taskStore";
import { fmtScore, PageHeader, pct, ScorePill, SectionTitle, shortDate, StatusChip } from "../shared/bits";
import type { ClassDetail, Student } from "@/data/types";
import { t } from "@/i18n";

const c = t.teacher.cls;

function cellColor(v: number) {
  if (v >= 75) return `color-mix(in oklab, var(--success) ${Math.round(20 + (v - 75) * 2.4)}%, var(--surface))`;
  if (v >= 55) return `color-mix(in oklab, var(--gold) ${Math.round(18 + (75 - v) * 1.2)}%, var(--surface))`;
  return `color-mix(in oklab, var(--ember) ${Math.round(22 + (55 - v) * 1.4)}%, var(--surface))`;
}

function scoreBg(s: number) {
  return s >= 5 ? "bg-success-soft text-success-ink" : s === 4 ? "bg-info-soft text-info-ink" : s === 3 ? "bg-gold-soft text-gold-ink" : "bg-ember-soft text-ember-ink";
}

function StudentsTab({ detail }: { detail: ClassDetail }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"name" | "avg">("name");
  const nav = useNavigate();
  const list = useMemo(() => {
    const f = detail.students.filter((s) => s.full_name.toLowerCase().includes(q.toLowerCase()));
    return [...f].sort((a, b) => (sort === "name" ? a.full_name.localeCompare(b.full_name) : b.avg_score - a.avg_score));
  }, [detail.students, q, sort]);

  const [add, setAdd] = useState(false);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const addDlg = <AddStudentsDialog classId={detail.cls.id} open={add} onOpenChange={setAdd} />;
  if (!detail.students.length) return <><EmptyState title={c.emptyStudents} action={t.students.add} onAction={() => setAdd(true)} />{addDlg}</>;

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button icon={<UserPlus className="size-4" />} onClick={() => setAdd(true)}>{t.students.add}</Button>
        {detail.students.length > 1 && <Button variant="secondary" icon={<Users className="size-4" />} onClick={() => setPair(["", ""])}>{t.students.merge}</Button>}
      </div>
      <MergeNotices detail={detail} onMerge={setPair} />
      {addDlg}
      <MergeDialog classId={detail.cls.id} students={detail.students} pair={pair} onClose={() => setPair(null)} />
      <div className="mb-4 flex gap-2">
        <Input className="flex-1" icon={<Search className="size-4" />} placeholder={c.searchStudent} aria-label={c.searchStudent} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="secondary" icon={<ArrowDownUp className="size-4" />} onClick={() => setSort(sort === "name" ? "avg" : "name")} aria-label={c.sortBy}>
          <span className="hidden sm:inline">{sort === "name" ? c.cols.name : c.cols.avg}</span>
        </Button>
      </div>
      {list.length === 0 ? (
        <EmptyState compact mood="thinking" title={c.noResults} />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead className="hidden bg-surface-2/60 text-left text-xs font-semibold uppercase tracking-wide text-muted md:table-header-group">
              <tr>
                <th className="px-4 py-3" scope="col">{c.cols.name}</th>
                <th className="px-4 py-3" scope="col">{c.cols.avg}</th>
                <th className="px-4 py-3" scope="col">{c.cols.last}</th>
                <th className="px-4 py-3" scope="col">{c.cols.trend}</th>
                <th className="px-4 py-3" scope="col">{c.cols.status}</th>
              </tr>
            </thead>
            <tbody>
                {list.map((s) => (
                  <motion.tr
                    key={s.id}
                    layout
                    onClick={() => nav(`/teacher/students/${s.id}`)}
                    className="cursor-pointer border-t border-border transition-colors first:border-0 hover:bg-surface-2/60"
                  >
                    <td className="px-4 py-3">
                      <Link to={`/teacher/students/${s.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <Avatar name={s.full_name} color={s.avatar_color} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{s.full_name}{s.manual && <span className="ml-2 text-xs font-normal text-muted">{t.students.noAccount}</span>}</span>
                          <span className="block md:hidden"><StatusChip status={s.status} /></span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3"><ScorePill score={s.avg_score} /></td>
                    <td className="hidden max-w-[220px] truncate px-4 py-3 text-sm text-muted md:table-cell">{s.last_submission_title ?? <span className="text-ember-ink">{c.noSubmission}</span>}</td>
                    <td className="hidden px-4 py-3 md:table-cell"><Sparkline data={s.trend} width={84} height={26} color={s.trend.at(-1)! >= s.trend[0] ? "var(--success)" : "var(--ember)"} /></td>
                    <td className="hidden px-4 py-3 md:table-cell"><StatusChip status={s.status} /></td>
                  </motion.tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function JournalTab({ detail }: { detail: ClassDetail }) {
  const hws = detail.homeworks.filter((h) => h.workflow_status === "checked").slice(0, 12).reverse();
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-sm text-muted">
        <span className="flex items-center gap-1.5"><span className="grid size-5 place-items-center rounded-[6px] border-2 border-dashed border-ember/60 text-[10px] text-ember-ink">—</span>{c.legendMissing}</span>
        <span className="flex items-center gap-1.5"><Clock3 className="size-4 text-gold-ink" />{c.legendLate}</span>
      </div>
      <div className="card overflow-auto">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted">{c.cols.name}</th>
              {hws.map((h) => (
                <th key={h.id} scope="col" className="px-1.5 py-3 text-center text-xs font-semibold text-muted" title={h.title}>
                  {shortDate(h.created_at)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {detail.students.map((s) => (
              <tr key={s.id}>
                <th scope="row" className="sticky left-0 z-10 max-w-[180px] truncate border-t border-border bg-surface px-4 py-2 text-left font-medium">
                  <Link to={`/teacher/students/${s.id}`} className="hover:underline">{s.full_name}</Link>
                </th>
                {hws.map((h) => {
                  const cell = detail.gradebook.find((g) => g.homework_id === h.id && g.student_id === s.id);
                  return (
                    <td key={h.id} className="border-t border-border px-1.5 py-1.5 text-center">
                      {!cell || cell.missing ? (
                        <span className="mx-auto grid size-8 place-items-center rounded-[8px] border-2 border-dashed border-ember/50 text-ember-ink" aria-label={c.legendMissing}>—</span>
                      ) : (
                        <span className={cn("relative mx-auto grid size-8 place-items-center rounded-[8px] font-display text-sm font-bold tnum", scoreBg(cell.score ?? 0))}>
                          {cell.score}
                          {cell.late && <Clock3 className="absolute -right-1 -top-1 size-3.5 rounded-full bg-surface text-gold-ink" aria-label={c.legendLate} />}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HomeworksTab({ detail }: { detail: ClassDetail }) {
  return (
    <div className="space-y-8">
      <TaskList kind="homework" classId={detail.cls.id} />
      {detail.homeworks.length > 0 && (
        <section>
          <SectionTitle title={t.tasks.archive} />
          <ArchiveList detail={detail} />
        </section>
      )}
    </div>
  );
}

function ArchiveList({ detail }: { detail: ClassDetail }) {
  return (
    <Stagger as="ul" className="space-y-3">
      {detail.homeworks.map((h) => {
        const rate = (h.submitted_count ?? 0) / (h.assigned_count || 1);
        return (
          <StaggerItem as="li" key={h.id}>
            <Card className="flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-semibold">{h.title}</p>
                  {h.workflow_status !== "checked" && <Badge tone="primary" size="sm">{t.ui.new}</Badge>}
                </div>
                <p className="text-sm text-muted">{shortDate(h.created_at)} · {c.hwSubmitted(h.submitted_count ?? 0, h.assigned_count ?? 0)}</p>
              </div>
              <div className="w-32"><ProgressBar value={rate} tone={rate > 0.85 ? "success" : "gold"} height={6} label={pct(rate)} /></div>
              <div className="flex w-20 items-center justify-end gap-2">
                <span className="text-xs text-muted">{c.hwAvg}</span>
                <ScorePill score={h.avg_score} />
              </div>
            </Card>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

function AnalysisTab({ detail }: { detail: ClassDetail }) {
  const plan = useUi((s) => s.teacherPlan);
  const [preview, setPreview] = useState(false);
  const unlocked = plan === "pro" || preview;
  const { data: summary, isLoading } = useQuery({ queryKey: ["classAi", detail.cls.id], queryFn: () => api.getClassAiSummary(detail.cls.id), enabled: unlocked });
  const nav = useNavigate();
  const { data: topics = [] } = useTopics();
  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <Card className="p-5 xl:col-span-8">
        <SectionTitle title={c.heatmapTitle} subtitle={c.heatmapHint} />
        <div className="overflow-auto">
          <table className="w-max min-w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th />
                {topics.map((tp) => (
                  <th key={tp.id} scope="col" className="h-24 w-11 align-bottom">
                    <span className="inline-block origin-bottom-left translate-x-5 -rotate-45 whitespace-nowrap font-semibold text-muted">{tp.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.students.map((s: Student) => (
                <tr key={s.id}>
                  <th scope="row" className="max-w-[150px] truncate pr-2 text-left font-medium">{s.full_name}</th>
                  {topics.map((tp) => {
                    const v = s.mastery[tp.id];
                    return (
                      <td key={tp.id} title={`${s.full_name} · ${tp.name}: ${v}%`} className="h-8 w-11 rounded-[6px] text-center font-semibold tnum" style={{ background: cellColor(v) }}>
                        {v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="relative xl:col-span-4">
        <Card className="h-full p-5">
          <SectionTitle title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-primary" /> {c.aiTitle} <Badge tone="violet" size="sm">Pro</Badge></span>} />
          {unlocked ? (
            isLoading ? (
              <div className="space-y-3" role="status" aria-label={c.aiLoading}>
                <div className="flex items-center gap-3"><Uchqun mood="thinking" size={44} /><p className="text-sm text-muted">{c.aiLoading}</p></div>
                <Skeleton className="h-3.5" /><Skeleton className="h-3.5" /><Skeleton className="h-3.5 w-2/3" />
              </div>
            ) : (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <p className="text-[15px] leading-relaxed">{summary}</p>
                {plan !== "pro" && <p className="mt-4 text-xs text-muted">{c.aiPreviewNote}</p>}
              </motion.div>
            )
          ) : (
            <div className="relative">
              <p className="select-none text-[15px] leading-relaxed blur-[5px]" aria-hidden>
                Sinfning 60% kasrlarni qoʻshishda maxrajni unutyapti. Tenglamalar boʻyicha natijalar yaxshi. Tavsiya: keyingi darsda umumiy maxrajni takrorlang.
              </p>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="grid size-11 place-items-center rounded-full bg-violet-soft text-violet"><Lock className="size-5" /></span>
                <p className="mt-2 text-sm font-semibold">{c.aiLocked}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button size="sm" onClick={() => nav("/teacher/profile#plan")}>{c.aiUnlock}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setPreview(true)}>{t.common.open}</Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function ClassPage() {
  const { id = "" } = useParams();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") ?? "students";
  const { data, isLoading, isError, refetch } = useClassDetail(id);
  const [invite, setInvite] = useState(false);
  const tg = sp.get("tg") === "1";
  const setTg = (v: boolean) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set("tg", "1"); else n.delete("tg"); return n; }, { replace: true });
  const tgLink = useClassGroups((s) => s.links[id]);
  const taskCount = useTasks((s) => s.tasks.filter((x) => x.kind === "homework" && x.class_id === id).length);

  if (isLoading) return <SkeletonPage />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  return (
    <Page>
      <PageHeader
        back={
          <Link to="/teacher/classes" className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-[10px] px-2 text-sm font-semibold text-muted hover:text-text">
            <ChevronLeft className="size-4" /> {t.teacher.classes.title}
          </Link>
        }
        title={<>{data.cls.name} <span className="text-muted">· {data.cls.subject}</span></>}
        subtitle={`${t.common.students(data.cls.student_count)} · ${t.teacher.classes.avg} ${fmtScore(data.cls.avg_score)} · ${t.teacher.classes.rate} ${pct(data.cls.submission_rate)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant={tgLink ? "ghost" : "secondary"} icon={<Send className={cn("size-4", tgLink && "text-[#2AABEE]")} />} onClick={() => setTg(true)}>
              {tgLink ? tgLink.group.title : "Telegram guruh"}
            </Button>
            <Button variant="secondary" icon={<QrCode className="size-4" />} onClick={() => setInvite(true)}>{t.teacher.classes.invite}</Button>
          </div>
        }
      />
      <Tabs
        value={tab}
        onValueChange={(v) => setSp({ tab: v }, { replace: true })}
        items={[
          { value: "students", label: c.tabs.students, count: data.students.length },
          { value: "journal", label: c.tabs.journal },
          { value: "homeworks", label: c.tabs.homeworks, count: taskCount + data.homeworks.length },
          { value: "analysis", label: c.tabs.analysis },
        ]}
      >
        <div className="mt-5">
          <TabPanel value="students"><StudentsTab detail={data} /></TabPanel>
          <TabPanel value="journal"><JournalTab detail={data} /></TabPanel>
          <TabPanel value="homeworks"><HomeworksTab detail={data} /></TabPanel>
          <TabPanel value="analysis"><ClassStats detail={data} /><AnalysisTab detail={data} /></TabPanel>
        </div>
      </Tabs>
      <Dialog open={tg} onOpenChange={setTg} title={`${data.cls.name} · Telegram guruh`} description="Har tekshiruvdan keyin bot xulosa va reytingni shu guruhga yuboradi" size="sm">
        <div className="pb-4"><TelegramGroupCard classId={id} className={data.cls.name} /></div>
      </Dialog>
      <Dialog open={invite} onOpenChange={setInvite} title={`${data.cls.name} · ${t.teacher.classes.invite}`} size="sm">
        <div className="pb-4"><ClassInvite cls={data.cls} /></div>
      </Dialog>
    </Page>
  );
}
