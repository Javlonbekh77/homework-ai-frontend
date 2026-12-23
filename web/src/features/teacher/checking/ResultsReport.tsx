import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { AlertTriangle, Eye, FileSpreadsheet, FileText, Send, Trophy } from "lucide-react";
import type { JobResultRow } from "@/data/types";
import { omrReport } from "@/data/api/omrReport";
import { Card } from "@/design/ui/Card";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Avatar } from "@/design/ui/Avatar";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { useClassGroups } from "@/features/telegram/classGroups";
import { download, fileName, grades, hardest, ranking, toCsv, toReport, type RankRow } from "@/features/telegram/report";
import { ScorePill } from "../shared/bits";
import { t } from "@/i18n";

const medal = ["🥇", "🥈", "🥉"];
const gradeTone: Record<number, string> = { 5: "bg-success", 4: "bg-[#3B82F6]", 3: "bg-gold", 2: "bg-ember" };

function Podium({ top }: { top: RankRow[] }) {
  // 2-o'rin chapda, 1-o'rin o'rtada (balandroq), 3-o'rin o'ngda
  const order = [top[1], top[0], top[2]].filter(Boolean) as RankRow[];
  const h: Record<number, string> = { 1: "h-28", 2: "h-20", 3: "h-14" };
  return (
    <div className="flex items-end justify-center gap-3 pt-2 sm:gap-6">
      {order.map((r, i) => (
        <motion.div
          key={r.student_id}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 * i, type: "spring", stiffness: 260, damping: 22 }}
          className="flex w-24 flex-col items-center sm:w-32"
        >
          <span className="text-3xl">{medal[r.rank - 1] ?? r.rank}</span>
          <Avatar name={r.student_name} size={r.rank === 1 ? 56 : 44} />
          <p className="mt-1 line-clamp-2 text-center text-sm font-semibold leading-tight">{r.student_name}</p>
          <p className="text-xs font-semibold text-muted tnum">{r.correct}/{r.total} · {r.pct}%</p>
          <div className={cn("mt-2 grid w-full place-items-center rounded-t-[14px] font-display text-2xl font-bold text-white", h[r.rank] ?? "h-12", r.rank === 1 ? "bg-gradient-to-b from-[#F5A524] to-[#F07A2B]" : r.rank === 2 ? "bg-[#9AA4B2]" : "bg-[#C08A5B]")}>
            {r.rank}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function reportHtml(title: string, sub: string, rows: RankRow[], avg: number, hard: [string, number][]) {
  const e = (s: string | number) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const g = grades(rows);
  const body = rows
    .map((r) => `<tr><td>${medal[r.rank - 1] ?? r.rank}</td><td>${e(r.student_name)}</td><td>${r.correct}/${r.total}</td><td><div class="bar"><i style="width:${r.pct}%"></i></div>${r.pct}%</td><td><b>${r.score}</b></td></tr>`)
    .join("");
  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>${e(title)}</title><style>
body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2430;margin:32px}
h1{margin:0;font-size:24px}.sub{color:#6b7280;margin:4px 0 20px}
.kpi{display:flex;gap:12px;margin-bottom:20px}.kpi div{border:1px solid #e5e7eb;border-radius:12px;padding:10px 14px}.kpi b{display:block;font-size:20px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px;border-bottom:1px solid #eef0f3}th{color:#6b7280;font-size:12px;text-transform:uppercase}
.bar{display:inline-block;width:120px;height:8px;background:#eef0f3;border-radius:4px;margin-right:8px;vertical-align:middle}.bar i{display:block;height:100%;background:#F07A2B;border-radius:4px}
.brand{margin-top:24px;color:#9ca3af;font-size:12px}.brand b{color:#F07A2B}
@media print{body{margin:12mm}}</style></head><body>
<h1>${e(title)}</h1><p class="sub">${e(sub)} · ${new Date().toLocaleDateString("uz-UZ")}</p>
<div class="kpi"><div>Tekshirildi<b>${rows.length}</b></div><div>Oʻrtacha<b>${avg}%</b></div><div>Baholar<b>5:${g[5]} · 4:${g[4]} · 3:${g[3]} · 2:${g[2]}</b></div>${hard.length ? `<div>Eng koʻp xato<b>${hard.slice(0, 3).map(([q, n]) => `${e(q)} (${n})`).join(", ")}</b></div>` : ""}</div>
<table><thead><tr><th>Oʻrin</th><th>Oʻquvchi</th><th>Toʻgʻri</th><th>Foiz</th><th>Baho</th></tr></thead><tbody>${body}</tbody></table>
<p class="brand"><b>Smart</b>Check</p><script>onload=()=>setTimeout(()=>print(),300)</script></body></html>`;
}

/** Tekshiruvdan keyingi tahlil: podium, ko'rsatkichlar, reyting, yuklab olish, Telegramga yuborish */
export function ResultsReport({ jobId, title, classId, className, kind, rows, onDetail }: { jobId: string; title: string; classId?: string; className: string; kind: "test" | "control"; rows: JobResultRow[]; onDetail: (r: JobResultRow) => void }) {
  const rank = ranking(rows);
  const failed = rows.filter((r) => r.error || !r.total);
  const avg = rank.length ? Math.round(rank.reduce((a, r) => a + r.pct, 0) / rank.length) : 0;
  const g = grades(rank);
  const hard = hardest(rows);
  const link = useClassGroups((s) => (classId ? s.links[classId] : undefined));
  const sent = useClassGroups((s) => !!s.sent[jobId]);
  const [sending, setSending] = useState(false);
  const item = kind === "test" ? t.ai.question : t.ai.problem;

  const sendTg = async () => {
    if (!link) return;
    setSending(true);
    try {
      await omrReport.send(toReport(link.group.id, `${className} · ${title}`, kind, rows));
      useClassGroups.getState().markSent(jobId);
      toast.success("Xulosa Telegram guruhga yuborildi", { body: link.group.title });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Yuborilmadi");
    } finally {
      setSending(false);
    }
  };

  const pdf = () => {
    const w = window.open(URL.createObjectURL(new Blob([reportHtml(title, className, rank, avg, hard.map(([q, n]) => [item(q), n]))], { type: "text/html" })), "_blank");
    if (!w) toast.error("Brauzer yangi oynani toʻsdi — ruxsat bering");
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <Card className="overflow-hidden p-5 md:p-7">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="grid size-11 place-items-center rounded-[14px] bg-gold-soft text-gold-ink"><Trophy className="size-6" /></span>
          <div className="mr-auto">
            <p className="font-display text-xl font-bold">Natijalar tahlili</p>
            <p className="text-sm text-muted">{className} · {title}</p>
          </div>
          <Button size="sm" variant="secondary" icon={<FileSpreadsheet className="size-4" />} onClick={() => download(toCsv(`${className} · ${title}`, rows), fileName(`${className} ${title}`, "csv"))}>Excel</Button>
          <Button size="sm" variant="secondary" icon={<FileText className="size-4" />} onClick={pdf}>PDF</Button>
          {link ? (
            <Button size="sm" icon={<Send className="size-4" />} loading={sending} onClick={() => void sendTg()} title={link.group.title}>
              Telegramga{sent ? " ✓" : ""}
            </Button>
          ) : (
            classId && <Link to={`/teacher/classes/${classId}?tg=1`}><Button size="sm" variant="ghost" icon={<Send className="size-4" />}>Guruhni ulash</Button></Link>
          )}
        </div>

        {rank.length > 0 && <Podium top={rank.slice(0, 3)} />}

        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-[16px] bg-surface-2 p-3">
            <p className="text-xs font-semibold text-muted">Tekshirildi</p>
            <p className="font-display text-2xl font-bold tnum">{rank.length}</p>
          </div>
          <div className="rounded-[16px] bg-surface-2 p-3">
            <p className="text-xs font-semibold text-muted">Oʻrtacha</p>
            <p className="font-display text-2xl font-bold tnum">{avg}%</p>
          </div>
          <div className="col-span-2 rounded-[16px] bg-surface-2 p-3">
            <p className="mb-2 text-xs font-semibold text-muted">Baholar</p>
            <div className="flex h-3 overflow-hidden rounded-full bg-border">
              {([5, 4, 3, 2] as const).map((b) => g[b] > 0 && <span key={b} className={gradeTone[b]} style={{ width: `${(100 * g[b]) / Math.max(1, rank.length)}%` }} />)}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs font-semibold tnum">
              {([5, 4, 3, 2] as const).map((b) => (
                <span key={b} className="inline-flex items-center gap-1"><i className={cn("size-2 rounded-full", gradeTone[b])} />{b} — {g[b]}</span>
              ))}
            </div>
          </div>
        </div>
        {hard.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[16px] bg-ember-soft/40 p-3 text-sm">
            <AlertTriangle className="size-4 text-ember-ink" />
            <span className="font-semibold">Eng koʻp xato:</span>
            {hard.map(([q, n]) => <Badge key={q} size="sm" tone="ember">{item(q)} · {n} ta</Badge>)}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <p className="border-b border-border px-4 py-3 font-display font-semibold">Reyting</p>
        <ol>
          {rank.map((r, i) => (
            <motion.li
              key={r.student_id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i, 12) * 0.03 }}
              className="flex items-center gap-2 border-t border-border px-3 py-2.5 first:border-t-0 sm:gap-3 sm:px-4"
            >
              <span className="w-8 text-center font-display font-bold tnum">{medal[r.rank - 1] ?? r.rank}</span>
              <span className="hidden sm:block"><Avatar name={r.student_name} size={32} /></span>
              <Link to={`/teacher/students/${r.student_id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{r.student_name}</Link>
              <div className="hidden w-40 items-center gap-2 sm:flex">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-border">
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-[#F5A524] to-[#F07A2B]" initial={{ width: 0 }} animate={{ width: `${r.pct}%` }} transition={{ duration: 0.6, delay: 0.1 + Math.min(i, 12) * 0.03 }} />
                </div>
                <span className="w-9 text-right text-xs font-semibold text-muted tnum">{r.pct}%</span>
              </div>
              <span className="w-12 text-right text-sm tnum">{r.correct}/{r.total}</span>
              {r.uncertain > 0 && <Badge tone="gold" size="sm">{r.uncertain}?</Badge>}
              <ScorePill score={r.score} />
              {r.detail && (
                <Button size="sm" variant="ghost" className="px-2" icon={<Eye className="size-4" />} aria-label={t.ai.detail} onClick={() => onDetail(r)}>
                  <span className="hidden sm:inline">{t.ai.detail}</span>
                </Button>
              )}
            </motion.li>
          ))}
          {failed.map((r) => (
            <li key={r.student_id} className="flex items-center gap-3 border-t border-border px-4 py-2.5 opacity-70">
              <span className="w-8 text-center">—</span>
              <Avatar name={r.student_name} size={32} />
              <span className="min-w-0 flex-1 truncate font-medium">{r.student_name}</span>
              <span className="text-xs text-ember-ink">{r.error ?? "Oʻqilmadi"}</span>
            </li>
          ))}
        </ol>
      </Card>
    </motion.div>
  );
}
