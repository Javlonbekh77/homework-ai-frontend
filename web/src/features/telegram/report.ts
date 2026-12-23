import type { ReportInput } from "@/data/api/omrReport";
import type { JobResultDetail, JobResultRow } from "@/data/types";

export interface RankRow extends JobResultRow {
  rank: number;
  pct: number;
}

/** Reyting: to'g'ri javoblar ulushi bo'yicha (teng bo'lsa — bir xil o'rin) */
export function ranking(rows: JobResultRow[]): RankRow[] {
  const ok = rows.filter((r) => !r.error && r.total > 0);
  const sorted = [...ok].map((r) => ({ ...r, pct: Math.round((100 * r.correct) / r.total), rank: 0 })).sort((a, b) => b.pct - a.pct || b.correct - a.correct || a.student_name.localeCompare(b.student_name));
  sorted.forEach((r, i) => (r.rank = i > 0 && sorted[i - 1].pct === r.pct && sorted[i - 1].correct === r.correct ? sorted[i - 1].rank : i + 1));
  return sorted;
}

const label = (d: JobResultDetail) => ("question" in d ? d.question : d.problem_number);

/** Eng ko'p xato qilingan savol/misollar: [[raqam, xato soni], ...] */
export function hardest(rows: JobResultRow[], top = 5): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) for (const d of r.detail ?? []) if (d.status === "incorrect" || d.status === "missing") m.set(label(d), (m.get(label(d)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, top);
}

export function grades(rows: JobResultRow[]): Record<2 | 3 | 4 | 5, number> {
  const g = { 2: 0, 3: 0, 4: 0, 5: 0 } as Record<2 | 3 | 4 | 5, number>;
  for (const r of rows) if (!r.error && r.score >= 2 && r.score <= 5) g[r.score as 2 | 3 | 4 | 5]++;
  return g;
}

/** Telegram xulosasi uchun faqat raqamlar va ismlar (matn serverda tuziladi) */
export function toReport(chatId: number, title: string, kind: "test" | "control", rows: JobResultRow[], classSize?: number): ReportInput {
  const r = ranking(rows);
  const total = Math.max(1, ...r.map((x) => x.total));
  return {
    chat_id: chatId,
    title,
    kind,
    total_q: total,
    checked: r.length,
    class_size: classSize ?? null,
    scores: r.map((x) => x.correct),
    grades: r.map((x) => x.score),
    hard: hardest(rows).flatMap(([q, n]) => (/^\d+$/.test(q) ? [[Number(q), n] as [number, number]] : [])),
    rows: r.map((x) => ({ label: x.student_name, correct: x.correct, total: x.total })),
  };
}

/** Excel ochadigan CSV (UTF-8 BOM bilan — o'zbekcha harflar buzilmaydi) */
export function toCsv(title: string, rows: JobResultRow[]): Blob {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["O'rin", "O'quvchi", "To'g'ri", "Jami", "Foiz", "Baho", "Noaniq"];
  const lines = [esc(title), head.map(esc).join(";"), ...ranking(rows).map((r) => [r.rank, r.student_name, r.correct, r.total, `${r.pct}%`, r.score, r.uncertain].map(esc).join(";"))];
  return new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function fileName(title: string, ext: string) {
  const d = new Date().toISOString().slice(0, 10);
  return `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "natija"}-${d}.${ext}`;
}
