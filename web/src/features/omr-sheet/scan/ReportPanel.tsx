/**
 * Skaner sessiyasi natijalari: qisqa xulosa va uni Telegram orqali ota-onalar guruhiga yuborish.
 * Standart holatda guruhga faqat umumiy xulosa ketadi; o'quvchilar ro'yxati — o'qituvchi tanlasa.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Send, Users, X } from "lucide-react";
import type { OmrTest } from "@/data/types";
import { omrReport, ReportError, savedGroup, saveGroup, type BotStatus, type TgGroup } from "@/data/api/omrReport";
import { Button } from "@/design/ui/Button";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";
import { gradeLocked, type Locked } from "./stability";
import type { ScanRecord } from "./SheetScanPage";

const r = t.scan.report;

export type Summary = {
  checked: number;
  totalQ: number;
  scores: number[];
  hard: [number, number][];
  rows: { label: string; correct: number; total: number }[];
};

/** Sessiya yozuvlaridan xulosa (React'siz, sinash oson) */
export function summarize(records: ScanRecord[], keys: string[] | null): Summary {
  const totalQ = Math.max(1, ...records.map((x) => x.total));
  const scored = records.filter((x) => x.correct !== null);
  const wrong = new Map<number, number>();
  for (const rec of records) {
    const g = gradeLocked({ meta: { var: rec.variant, q: rec.total }, answers: rec.answers } as unknown as Locked, keys);
    g?.perQ.forEach((k, i) => {
      if (k === "wrong") wrong.set(i + 1, (wrong.get(i + 1) ?? 0) + 1);
    });
  }
  const hard = [...wrong.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 5) as [number, number][];
  return {
    checked: records.length,
    totalQ,
    scores: scored.map((x) => x.correct!),
    hard,
    rows: scored.map((x) => ({
      label: x.name ?? (x.student_number ? `№${x.student_number}` : (x.student_id ?? "?")),
      correct: x.correct!,
      total: x.total,
    })),
  };
}

export function ReportPanel({ records, test, classSize, onClose }: { records: ScanRecord[]; test: OmrTest | null; classSize: number; onClose: () => void }) {
  const s = useMemo(() => summarize(records, test?.keys ?? null), [records, test]);
  const avg = s.scores.length ? s.scores.reduce((a, b) => a + b, 0) / s.scores.length : null;

  const [bot, setBot] = useState<BotStatus | null>(null);
  const [botErr, setBotErr] = useState(false);
  const [group, setGroup] = useState<TgGroup | null>(savedGroup);
  const [found, setFound] = useState<TgGroup[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [withList, setWithList] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<"sent" | string | null>(null);

  useEffect(() => {
    omrReport.status().then(setBot, () => setBotErr(true));
  }, []);

  const find = async () => {
    setFinding(true);
    setResult(null);
    try {
      const g = await omrReport.groups();
      setFound(g);
      if (g.length === 1) {
        setGroup(g[0]);
        saveGroup(g[0]);
      }
    } catch (e) {
      setResult(e instanceof ReportError ? e.message : r.failed);
    } finally {
      setFinding(false);
    }
  };

  const send = async () => {
    if (!group) return;
    setSending(true);
    setResult(null);
    try {
      await omrReport.send({
        chat_id: group.id,
        title: test?.title ?? r.untitled,
        total_q: s.totalQ,
        checked: s.checked,
        class_size: classSize || null,
        scores: s.scores,
        hard: s.hard,
        rows: withList ? s.rows : null,
      });
      setResult("sent");
    } catch (e) {
      setResult(e instanceof ReportError && e.status !== 0 ? e.message : r.failed);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-h-[75%] overflow-y-auto rounded-t-3xl bg-white px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 text-slate-900 dark:bg-slate-900 dark:text-white">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-base font-bold">{r.title}</h2>
        <button aria-label={r.close} onClick={onClose} className="grid size-9 place-items-center rounded-full bg-slate-100 dark:bg-slate-800">
          <X className="size-5" />
        </button>
      </div>

      {/* xulosa */}
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label={r.checked} value={classSize ? `${s.checked}/${classSize}` : String(s.checked)} />
        <Stat label={r.avg} value={avg === null ? "—" : `${avg.toFixed(1)}/${s.totalQ}`} />
        <Stat label={r.percent} value={avg === null ? "—" : `${Math.round((100 * avg) / s.totalQ)}%`} />
      </div>
      {avg === null && s.checked > 0 && <p className="mt-2 text-xs text-amber-600">{r.noKey}</p>}
      {s.hard.length > 0 && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{r.hard(s.hard.map(([q, n]) => r.hardItem(q, n)).join(", "))}</p>}

      {/* Telegram */}
      <div className="mt-4 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Send className="size-4 text-sky-500" />
          {r.tgTitle}
        </div>

        {botErr ? (
          <p className="mt-2 text-xs text-red-600">{r.failed}</p>
        ) : bot === null ? (
          <p className="mt-2 text-xs text-slate-500">{r.checking}</p>
        ) : !bot.configured ? (
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{r.notConfigured}</p>
        ) : bot.error ? (
          <p className="mt-2 text-xs text-red-600">{r.botError(bot.error)}</p>
        ) : (
          <>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{r.howTo(bot.bot ?? "bot")}</p>

            <div className="mt-3 flex items-center gap-2">
              <Users className="size-4 shrink-0 text-slate-500" />
              <span className={cn("min-w-0 flex-1 truncate text-sm", !group && "text-slate-500")}>{group ? group.title : r.noGroup}</span>
              <Button size="sm" variant="secondary" loading={finding} onClick={find}>
                {group ? r.change : r.find}
              </Button>
            </div>

            {found && found.length === 0 && <p className="mt-2 text-xs text-amber-600">{r.noneFound(bot.bot ?? "bot")}</p>}
            {found && found.length > 1 && (
              <div role="radiogroup" aria-label={r.pick} className="mt-2 flex flex-col gap-1">
                {found.map((g) => (
                  <button
                    key={g.id}
                    role="radio"
                    aria-checked={group?.id === g.id}
                    onClick={() => {
                      setGroup(g);
                      saveGroup(g);
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm",
                      group?.id === g.id ? "border-sky-500 bg-sky-50 dark:bg-sky-950" : "border-slate-200 dark:border-slate-700",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{g.title}</span>
                    {group?.id === g.id && <Check className="size-4 text-sky-600" />}
                  </button>
                ))}
              </div>
            )}

            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 size-4" checked={withList} onChange={(e) => setWithList(e.target.checked)} />
              <span>
                {r.withList}
                <span className="block text-xs text-slate-500 dark:text-slate-400">{r.privacy}</span>
              </span>
            </label>

            <Button className="mt-3" block variant="fire" icon={<Send className="size-4" />} loading={sending} disabled={!group || s.checked === 0} onClick={send}>
              {r.send}
            </Button>
            {result === "sent" && <p className="mt-2 text-center text-sm font-semibold text-green-600">{r.sent(group?.title ?? "")}</p>}
          </>
        )}
        {result && result !== "sent" && <p className="mt-2 text-xs text-red-600">{result}</p>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-slate-100 px-2 py-2 dark:bg-slate-800">
      <div className="text-lg font-extrabold tabular-nums">{value}</div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
    </div>
  );
}
