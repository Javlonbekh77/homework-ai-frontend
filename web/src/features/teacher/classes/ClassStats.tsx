import { useMemo } from "react";
import { Card } from "@/design/ui/Card";
import { ScoreArea, StatusDonut, TopicBars } from "@/design/charts/LazyCharts";
import { useTopics } from "@/data/hooks";
import { fmtScore, pct, SectionTitle } from "../shared/bits";
import type { ClassDetail, StudentStatus } from "@/data/types";
import { t } from "@/i18n";

const c = t.teacher.cls;
const STATUSES: StudentStatus[] = ["excellent", "steady", "declining", "inactive"];
const statusColor: Record<StudentStatus, string> = { excellent: "var(--success)", steady: "var(--info)", declining: "var(--gold)", inactive: "var(--ember)" };

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;

/** Butun sinf boʻyicha umumiy statistika: asosiy raqamlar, holat, mavzular, dinamika */
export function ClassStats({ detail }: { detail: ClassDetail }) {
  const { cls, students } = detail;
  const { data: topics = [] } = useTopics();

  const statuses = useMemo(
    () => STATUSES.map((s) => ({ id: s, label: c.status[s], value: students.filter((x) => x.status === s).length, color: statusColor[s] })),
    [students],
  );
  const byTopic = useMemo(
    () => (students.length ? topics.map((tp) => ({ id: tp.id, label: tp.name, value: Math.round(mean(students.map((s) => s.mastery[tp.id]))) })).sort((a, b) => a.value - b.value) : []),
    [students, topics],
  );
  const trend = useMemo(() => {
    const weeks = Math.min(...students.map((s) => s.trend.length));
    if (!students.length || !weeks) return [];
    return Array.from({ length: weeks }, (_, i) => ({ week: `${i + 1}-h`, score: Math.round(mean(students.map((s) => s.trend[i])) * 10) / 10 }));
  }, [students]);

  if (!students.length) return null;
  const needHelp = students.filter((s) => s.status === "declining" || s.status === "inactive").length;
  const kpis = [
    { label: c.stats.students, value: String(students.length) },
    { label: c.stats.avg, value: fmtScore(cls.avg_score) },
    { label: c.stats.rate, value: pct(cls.submission_rate) },
    { label: c.stats.needHelp, value: String(needHelp) },
  ];

  return (
    <section aria-label={c.stats.title} className="mb-4 space-y-4">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="px-4 py-3">
            <dt className="text-sm text-muted">{k.label}</dt>
            <dd className="font-display text-2xl font-bold tnum">{k.value}</dd>
          </Card>
        ))}
      </dl>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card className="flex flex-col p-5">
          <SectionTitle title={c.stats.statusTitle} />
          <div className="flex flex-1 items-center gap-4">
            <div className="relative size-[150px] shrink-0" role="img" aria-label={statuses.map((s) => `${s.label}: ${s.value}`).join(", ")}>
              <StatusDonut data={statuses} />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
                <span className="font-display text-2xl font-bold leading-none tnum">{students.length}</span>
                <span className="mt-1 text-xs text-muted">{c.stats.studentsUnit}</span>
              </div>
            </div>
            <ul className="min-w-0 flex-1 space-y-2.5 text-sm">
              {statuses.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="size-3 shrink-0 rounded-[4px]" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 font-medium">{s.label}</span>
                  <span className="font-semibold tnum">{s.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
        <Card className="p-5">
          <SectionTitle title={c.stats.topicsTitle} />
          <div className="h-[230px]" role="img" aria-label={byTopic.map((x) => `${x.label}: ${x.value}%`).join(", ")}>
            <TopicBars data={byTopic} />
          </div>
        </Card>
        {trend.length > 0 && (
          <Card className="p-5 md:col-span-2 xl:col-span-1">
            <SectionTitle title={c.stats.trendTitle} />
            <div className="h-[200px]" role="img" aria-label={trend.map((g) => `${g.week}: ${fmtScore(g.score)}`).join(", ")}>
              <ScoreArea id="class-trend" data={trend} label={t.common.score} format={fmtScore} />
            </div>
          </Card>
        )}
      </div>
    </section>
  );
}
