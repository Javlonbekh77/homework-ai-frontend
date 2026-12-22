/**
 * Dars ovozi (ElevenLabs bilan oldindan yozilgan): public/tutor/voice/<dars>/manifest.json
 *   { "steps": { "s1": { "audio": "s1.mp3", "words": [{ "word": "Salom!", "start": 0, "end": 420 }, …] } } }
 * Fayllarni scripts/tutor-voice.mjs yaratadi. Ovoz boʻlmasa, dars subtitr bilan ishlayveradi.
 */
import type { WordTime } from "./timing";

/** rate — ijro tezligi (1.12 = biroz tezroq va ingichkaroq: ovoz jonliroq chiqadi). Soʻz vaqtlari oʻzgarmaydi:
 * pleyer soati ovozning oʻz vaqtiga qarab yuradi. */
export type VoiceStep = { audio: string; words: WordTime[]; rate?: number };
export type Voice = Record<string, VoiceStep>;

const cache = new Map<string, Promise<Voice | null>>();

export function loadVoice(lessonId: string): Promise<Voice | null> {
  let p = cache.get(lessonId);
  if (!p) {
    const base = `/tutor/voice/${encodeURIComponent(lessonId)}`;
    p = fetch(`${base}/manifest.json`)
      .then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null))
      .then((d: { steps?: Voice; rate?: number } | null) => {
        if (!d?.steps) return null;
        const out: Voice = {};
        for (const [id, st] of Object.entries(d.steps)) out[id] = { ...st, audio: `${base}/${st.audio}`, rate: st.rate ?? d.rate ?? 1 };
        return out;
      })
      .catch(() => null);
    cache.set(lessonId, p);
  }
  return p;
}
