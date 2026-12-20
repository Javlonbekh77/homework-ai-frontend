import { Check, CheckCheck, Eraser, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { cn } from "@/design/ui/cn";
import { normAnswer, type OmrRect } from "@/data/api/labOmr";
import { t } from "@/i18n";
import { useLab, type LabRead } from "./labStore";
import { confTone } from "./stats";

const u = t.lab;
const pctText = (c: number) => `${Math.round(c * 100)}%`;

const toneText = { success: "text-success-ink", gold: "text-gold-ink", ember: "text-ember-ink" } as const;
const toneBg = { success: "bg-success", gold: "bg-gold", ember: "bg-ember" } as const;

function place(r: OmrRect) {
  return { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` };
}

/** Rasm ustida backend qaytargan ramkalar: doira — olov rangi, toʻrtburchak — yashil, yorliq — ishonch rangi */
export function ResultOverlay({ read, threshold }: { read: LabRead; threshold: number }) {
  const { result } = read;
  return (
    <figure className="space-y-3">
      <div className="relative overflow-hidden rounded-[18px] border border-border bg-surface-2">
        <img src={read.imageUrl} alt={u.imageAlt} className="block h-auto w-full select-none" draggable={false} />
        <div className="pointer-events-none absolute inset-0">
          {result.items.map((it, i) => {
            const pTone = confTone(it.problem_conf, threshold);
            const aTone = it.box ? confTone(it.answer_conf, threshold) : "ember";
            return (
              <div key={i}>
                <div className="absolute rounded-[50%] border-[3px] border-primary shadow-[0_0_0_2px_rgba(255,255,255,0.6)]" style={place(it.circle)}>
                  <span className={cn("absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white", toneBg[pTone])}>
                    {it.problem} · {pctText(it.problem_conf)}
                  </span>
                </div>
                {it.box && (
                  <div className="absolute rounded-[6px] border-[3px] border-success shadow-[0_0_0_2px_rgba(255,255,255,0.6)]" style={place(it.box)}>
                    <span className={cn("absolute -top-6 left-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white", toneBg[aTone])}>
                      {it.answer} · {pctText(it.answer_conf)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
          {result.orphan_boxes.map((o, i) => (
            <div key={`o${i}`} className="absolute rounded-[6px] border-[3px] border-dashed border-muted" style={place(o.box)} />
          ))}
        </div>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-3.5 rounded-full border-[3px] border-primary" />{u.legendCircle}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3.5 rounded-[3px] border-[3px] border-success" />{u.legendBox}</span>
        {result.orphan_boxes.length > 0 && (
          <span className="inline-flex items-center gap-1.5"><span className="size-3.5 rounded-[3px] border-2 border-dashed border-muted" />{u.legendOrphan}</span>
        )}
        <span className="ml-auto tnum">{u.elapsed(result.elapsed_ms)}</span>
      </figcaption>
    </figure>
  );
}

/** Jadval: misol, oʻqilgan javob, ishonch, toʻgʻri javob maydoni */
export function ResultTable({ read, threshold }: { read: LabRead; threshold: number }) {
  const setTruth = useLab((s) => s.setTruth);
  const setTruths = useLab((s) => s.setTruths);
  const setProblem = useLab((s) => s.setProblem);
  const items = read.result.items;

  const fillAll = () => {
    const next: Record<number, string> = { ...read.truths };
    items.forEach((it, i) => {
      if (it.answer && !next[i]?.trim()) next[i] = it.answer;
    });
    setTruths(read.id, next);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button size="sm" variant="soft" icon={<CheckCheck className="size-4" />} onClick={fillAll}>
          {u.allCorrect}
        </Button>
        <Button size="sm" variant="ghost" icon={<Eraser className="size-4" />} onClick={() => setTruths(read.id, {})}>
          {u.clearTruth}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-[16px] border border-border">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2.5 font-semibold" title={u.colProblemHint}>{u.colProblem}</th>
              <th className="px-3 py-2.5 font-semibold">{u.colRead}</th>
              <th className="px-3 py-2.5 font-semibold">{u.colConf}</th>
              <th className="px-3 py-2.5 font-semibold">{u.colTruth}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => {
              const truth = read.truths[i] ?? "";
              const hasTruth = truth.trim() !== "";
              const ok = hasTruth && it.answer !== null && normAnswer(it.answer) === normAnswer(truth);
              const tone = it.answer ? confTone(it.answer_conf, threshold) : "ember";
              const low = !it.answer || it.answer_conf < threshold;
              return (
                <tr key={i} className={cn("border-t border-border", low && "bg-gold-soft/40")}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={read.problems[i] ?? it.problem}
                        onChange={(e) => setProblem(read.id, i, e.target.value)}
                        inputMode="numeric"
                        aria-label={`${u.colProblem} ${i + 1}: ${u.colProblemHint}`}
                        className={cn(
                          "h-11 w-16 rounded-[12px] border bg-surface px-2.5 font-display font-semibold tnum focus:outline-none focus:ring-4 focus:ring-primary/15",
                          read.problems[i] !== undefined && read.problems[i] !== it.problem ? "border-ember" : "border-border",
                        )}
                      />
                      <span className="text-xs text-muted tnum">{pctText(it.problem_conf)}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {it.answer !== null ? (
                      <span className="font-display text-base font-semibold tnum">{it.answer}</span>
                    ) : (
                      <span className="text-xs text-ember-ink">{u.noBox}</span>
                    )}
                    {low && it.answer !== null && <Badge tone="gold" size="sm" className="ml-2">{u.lowConf}</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-16 overflow-hidden rounded-full bg-surface-3">
                        <div className={cn("h-full rounded-full", toneBg[tone])} style={{ width: `${Math.round(it.answer_conf * 100)}%` }} />
                      </div>
                      <span className={cn("text-xs font-semibold tnum", toneText[tone])}>{pctText(it.answer_conf)}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={truth}
                        onChange={(e) => setTruth(read.id, i, e.target.value)}
                        inputMode="numeric"
                        placeholder={u.truthPlaceholder}
                        aria-label={`${u.colTruth}: ${u.problemN(it.problem)}`}
                        className={cn(
                          "h-11 w-24 rounded-[12px] border bg-surface px-3 font-display font-semibold tnum focus:outline-none focus:ring-4 focus:ring-primary/15",
                          !hasTruth ? "border-border" : ok ? "border-success" : "border-ember",
                        )}
                      />
                      {it.answer !== null && !hasTruth && (
                        <Button size="icon" variant="ghost" aria-label={`${u.confirm}: ${u.problemN(it.problem)}`} onClick={() => setTruth(read.id, i, it.answer ?? "")}>
                          <Check className="size-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Extras read={read} />
    </div>
  );
}

/** Suratda bor, lekin topilmagan misollar — eval uchun qoʻlda qoʻshiladi */
function Extras({ read }: { read: LabRead }) {
  const setExtras = useLab((s) => s.setExtras);
  const rows = read.extras;
  const put = (k: number, field: "misol" | "javob", value: string) => setExtras(read.id, rows.map((r, j) => (j === k ? { ...r, [field]: value } : r)));
  const field = "h-11 w-20 rounded-[12px] border border-border bg-surface px-2.5 font-display font-semibold tnum focus:outline-none focus:ring-4 focus:ring-primary/15";
  return (
    <div className="mt-4 rounded-[16px] border border-dashed border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{u.extrasTitle}</p>
          <p className="text-xs text-muted">{u.extrasHint}</p>
        </div>
        <Button size="sm" variant="soft" icon={<Plus className="size-4" />} onClick={() => setExtras(read.id, [...rows, { misol: "", javob: "" }])}>
          {u.addExtra}
        </Button>
      </div>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rows.map((r, k) => (
            <li key={k} className="flex items-center gap-2">
              <input value={r.misol} onChange={(e) => put(k, "misol", e.target.value)} inputMode="numeric" placeholder={u.extraMisol} aria-label={`${u.extraMisol} ${k + 1}`} className={field} />
              <span className="text-muted" aria-hidden>→</span>
              <input value={r.javob} onChange={(e) => put(k, "javob", e.target.value)} inputMode="numeric" placeholder={u.extraJavob} aria-label={`${u.extraJavob} ${k + 1}`} className={field} />
              <Button size="icon" variant="ghost" aria-label={`${u.removeExtra} ${k + 1}`} onClick={() => setExtras(read.id, rows.filter((_, j) => j !== k))}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
