import { normAnswer } from "@/data/api/labOmr";
import type { LabRead } from "./labStore";

export type Stats = {
  answers: number; // topilgan misollar
  checked: number; // toʻgʻri javobi kiritilganlar
  correct: number;
  above: number; // chegaradan yuqori ishonchli javoblar
  aboveChecked: number;
  aboveCorrect: number;
};

export const emptyStats = (): Stats => ({ answers: 0, checked: 0, correct: 0, above: 0, aboveChecked: 0, aboveCorrect: 0 });

/** Bitta rasm boʻyicha statistika. threshold — 0..1 */
export function readStats(r: LabRead, threshold: number, into: Stats = emptyStats()): Stats {
  r.result.items.forEach((it, i) => {
    into.answers++;
    const conf = it.answer ? it.answer_conf : 0;
    const isAbove = it.answer !== null && conf >= threshold;
    if (isAbove) into.above++;
    const truth = r.truths[i]?.trim();
    if (!truth) return;
    const ok = it.answer !== null && normAnswer(it.answer) === normAnswer(truth);
    into.checked++;
    if (ok) into.correct++;
    if (isAbove) {
      into.aboveChecked++;
      if (ok) into.aboveCorrect++;
    }
  });
  return into;
}

export function sessionStats(reads: LabRead[], threshold: number): Stats {
  const s = emptyStats();
  for (const r of reads) readStats(r, threshold, s);
  return s;
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

/** Ishonch rangi: chegaradan yuqori — yashil, unga yaqin — sariq, past — qizil */
export function confTone(conf: number, threshold: number): "success" | "gold" | "ember" {
  if (conf >= threshold) return "success";
  if (conf >= threshold - 0.2) return "gold";
  return "ember";
}
