/**
 * Uchqunning ogʻzi: aytilayotgan soʻzga qarab ochilib-yopiladi (0 — yopiq, 1 — toʻla ochiq).
 * Ovozli qadamlarda soʻz vaqtlari ElevenLabs'dan keladi, shuning uchun ogʻiz ovozga mos tushadi.
 */
import { motionValue } from "motion/react";
import type { WordTime } from "./timing";

export const mouth = motionValue(0);

const VOWEL = /[aeiouəаеёиоуыэюяʻ‘]/giu;

/** t (ms) paytida ogʻiz qanchalik ochiq: soʻz ichida boʻgʻinlar soniga qarab tebranadi */
export function mouthAt(words: WordTime[], t: number): number {
  const w = words.find((x) => x.start <= t && t < x.end);
  if (!w || !/[\p{L}\p{N}]/u.test(w.word)) return 0;
  const syl = Math.max(1, (w.word.match(VOWEL) ?? []).length);
  const p = ((t - w.start) / Math.max(60, w.end - w.start)) * syl;
  const open = Math.sin(Math.PI * (p % 1));
  return 0.2 + 0.8 * Math.pow(Math.max(0, open), 0.7);
}
