/**
 * Jonli skanerning qaror mantigʻi (React'siz, sinash oson):
 *  - kadr sifati boʻyicha maslahat (qiya, qorongʻi, uzoq, xira, QR);
 *  - oxirgi 5 kadrdan kamida 4 tasi bir xil oʻqilsa — natija "qulflanadi" (yashil, avtomatik olinadi);
 *  - server sekin boʻlsa (bepul server: kadr > SLOW_MS) — ketma-ket 2 ta bir xil oʻqish yetarli,
 *    aks holda bitta blank 20+ soniya kutadi (bitta kadrda javob xatosi sinovlarda 0 ta).
 */
import type { AnswerStatus, FrameResult, SheetMeta, SheetRead } from "@/data/api/omrSheet";

export const WINDOW = 5;
export const AGREE = 4;
export const AGREE_SLOW = 2;
export const SLOW_MS = 1200;
export const MAX_SKEW = 0.15; // qarama-qarshi tomonlar farqi 15% dan oshsa — "qiya"
export const MIN_BUBBLE_PX = 11;

export type Hint = "no_sheet" | "corners" | "dark" | "far" | "tilt" | "blur" | "no_qr" | "hold" | "ok";

export type Verdict = { q: number; status: AnswerStatus; choice: string | null; conf: number; center: [number, number] };

export type Locked = {
  key: string;
  meta: SheetMeta;
  studentNumber: number | null;
  answers: Verdict[];
  sheet: SheetRead; // oxirgi yaxshi kadrdagi oʻqish (rasm ustiga chizish uchun)
};

/** Bir kadrdagi asosiy blank: holati "ok" boʻlgan eng katta blank, boʻlmasa eng kattasi */
export function mainSheet(r: FrameResult): SheetRead | null {
  if (!r.sheets.length) return null;
  const area = (s: SheetRead) => {
    const [a, b, c, d] = s.corners;
    return Math.abs((a[0] - c[0]) * (b[1] - d[1]) - (b[0] - d[0]) * (a[1] - c[1])) / 2;
  };
  const sorted = [...r.sheets].sort((x, y) => Number(y.status === "ok") - Number(x.status === "ok") || area(y) - area(x));
  return sorted[0];
}

export function sheetKey(meta: SheetMeta, studentNumber: number | null): string {
  return `${meta.t}|${meta.s ?? `n${studentNumber ?? "?"}`}|${meta.var}`;
}

/** Kadr uchun bitta (eng muhim) maslahat */
export function frameHint(r: FrameResult, sheet: SheetRead | null): Hint {
  if (!sheet) return r.quality.markers > 0 ? "corners" : r.quality.dark ? "dark" : "no_sheet";
  if (r.quality.dark) return "dark";
  if (sheet.bubble_px !== undefined && sheet.bubble_px < MIN_BUBBLE_PX) return "far";
  if (r.quality.too_small) return "far";
  if (sheet.skew > MAX_SKEW) return "tilt";
  if (r.quality.blur) return "blur";
  if (sheet.status !== "ok" || !sheet.meta) return "no_qr";
  // jurnal raqami belgilanmagan boʻlsa ham natija olinadi (kartada "Jurnal raqami oʻqilmadi")
  return "ok";
}

type Entry = { key: string; sheet: SheetRead } | null;

/** Oxirgi kadrlar tarixi: faqat sifatli ("ok") kadrlar ovoz beradi */
export class Stabilizer {
  private hist: Entry[] = [];
  private latency = 0; // server javobi vaqtining silliq oʻrtachasi (ms)
  /** Qulflash uchun nechta kadr kelishishi kerak: tez serverda AGREE, sekinda AGREE_SLOW */
  need = AGREE;

  /** Har bir server javobidan keyin: kadr qancha vaqt olgani */
  observe(ms: number) {
    this.latency = this.latency ? this.latency * 0.7 + ms * 0.3 : ms;
    this.need = this.latency > SLOW_MS ? AGREE_SLOW : AGREE;
  }

  reset() {
    this.hist = [];
  }

  /** Qancha kadr kelishdi (0..AGREE) — progress halqasi uchun */
  progress = 0;

  push(sheet: SheetRead | null, hint: Hint): Locked | null {
    const ok = sheet && hint === "ok" && sheet.meta;
    this.hist.push(ok ? { key: sheetKey(sheet.meta!, sheet.student_number), sheet } : null);
    if (this.hist.length > WINDOW) this.hist.shift();
    const good = this.hist.filter((e): e is NonNullable<Entry> => !!e);
    if (!good.length) {
      this.progress = 0;
      return null;
    }
    const last = good[good.length - 1];
    const same = good.filter((e) => e.key === last.key);
    const need = this.need;
    this.progress = Math.min(need, same.length);
    if (same.length < need) return null;
    const meta = last.sheet.meta!;
    const answers: Verdict[] = [];
    for (let q = 1; q <= meta.q; q++) {
      const votes = new Map<string, number>();
      for (const e of same) {
        const a = e.sheet.answers.find((x) => x.q === q);
        const k = a ? `${a.status}:${a.choice ?? ""}` : "none";
        votes.set(k, (votes.get(k) ?? 0) + 1);
      }
      const [best, n] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
      if (n < need) {
        this.progress = need - 1;
        return null; // bu savol hali barqaror emas
      }
      const a = last.sheet.answers.find((x) => x.q === q);
      const [status, choice] = best.split(":") as [AnswerStatus, string];
      answers.push({ q, status, choice: choice || null, conf: a?.conf ?? 0, center: a?.center ?? [0, 0] });
    }
    return { key: last.key, meta, studentNumber: last.sheet.student_number, answers, sheet: last.sheet };
  }
}

export type Grade = { correct: number; total: number; perQ: ("correct" | "wrong" | "review" | "empty")[] };

/** Kalit: test.keys[var-1] (variantsiz — keys[0]); "-" yoki boʻsh — kalitsiz savol */
export function gradeLocked(l: Locked, keys: string[] | null): Grade | null {
  if (!keys?.length) return null;
  const key = (keys[Math.max(0, l.meta.var - 1)] ?? "").toUpperCase();
  let correct = 0;
  const perQ = l.answers.map((a) => {
    const k = key[a.q - 1];
    if (a.status === "unclear") return "review" as const; // oʻqituvchi koʻrib chiqadi
    if (a.status === "multiple") return "wrong" as const; // ikkita belgi — xato hisoblanadi
    if (a.status === "blank") return "empty" as const;
    if (k && k !== "-" && a.choice === k) {
      correct++;
      return "correct" as const;
    }
    return "wrong" as const;
  });
  return { correct, total: l.meta.q, perQ };
}
