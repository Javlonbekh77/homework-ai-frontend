/**
 * Subtitr vaqtlari. Hozir ovoz yoʻq: vaqt oʻqish tezligidan hisoblanadi (ReadingTiming).
 * Keyin TTS qoʻshilsa, `TtsTiming` shu interfeysni amalga oshiradi — pleyer kodi oʻzgarmaydi.
 */
export type WordTime = { word: string; start: number; end: number };

export interface TimingSource {
  /** qadam matnidagi har soʻz uchun boshlanish/tugash vaqti (ms, 1× tezlikda) */
  words(text: string): WordTime[];
}

/** 2,5 soʻz/soniya; uzun soʻzga koʻproq vaqt, nuqta va vergulda pauza */
export class ReadingTiming implements TimingSource {
  constructor(private readonly wordsPerSecond = 2.5) {}

  words(text: string): WordTime[] {
    const base = 1000 / this.wordsPerSecond;
    const out: WordTime[] = [];
    let t = 0;
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const letters = word.replace(/[^\p{L}\p{N}]/gu, "").length;
      const dur = base * (0.6 + Math.min(letters, 14) / 12);
      out.push({ word, start: Math.round(t), end: Math.round(t + dur) });
      t += dur;
      if (/[.!?]$/.test(word)) t += 420;
      else if (/[,;:—–]$/.test(word)) t += 200;
    }
    return out;
  }
}

export const defaultTiming: TimingSource = new ReadingTiming();
