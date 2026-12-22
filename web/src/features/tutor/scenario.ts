/**
 * Repetitor doskasi: dars ssenariysi.
 *
 * AI rasm yoki video chizmaydi — faqat shu JSON'ni yozadi: har qadamda nima deyiladi (`say`)
 * va doskada qaysi tayyor "gʻisht" (primitiv) qayerga chiziladi (`actions`). Chizish va harakatni pleyer qiladi.
 * Backend'dagi nusxasi: backend/app/tutor/scenario.py (Pydantic). Ikkalasi bir xil boʻlishi test bilan tekshiriladi.
 *
 * Doska — cheksiz katakli "fazo": hamma `at`, `from`, `to` kataklarda (1 katak = 40 birlik).
 * Kamera (`camera`) doskaning qaysi qismini koʻrsatishni aytadi; oʻquvchi doskani surib, kattalashtirib koʻra oladi.
 * AI yozgan darslar odatda 24 × 16 maydonda qoladi (kamera boʻlmasa — shu maydon koʻrsatiladi).
 */
import { z } from "zod";

export const BOARD_W = 24;
export const BOARD_H = 16;
/** fazo chegarasi (kataklarda): sahnalar shu ichida joylashadi */
export const WORLD = { minX: -40, minY: -40, maxX: 160, maxY: 160 } as const;

const pt = z.tuple([z.number(), z.number()]);
const color = z.enum(["chalk", "fire", "ember", "gold", "sky", "mint"]);
const size = z.enum(["s", "m", "l", "xl"]);
const base = { onWord: z.number().int().min(0).optional() };
const target = { target: z.string(), part: z.string().optional() };

export const ActionSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("write_text"), id: z.string(), text: z.string(), at: pt, size: size.optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("write_math"), id: z.string(), tex: z.string(), at: pt, size: size.optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("transform"), from: z.string(), id: z.string(), tex: z.string(), at: pt.optional(), size: size.optional(), ...base }),
  z.object({ do: z.literal("highlight"), ...target, color: color.optional(), ...base }),
  z.object({ do: z.literal("underline"), ...target, color: color.optional(), ...base }),
  z.object({ do: z.literal("cross_out"), ...target, ...base }),
  z.object({ do: z.literal("box"), target: z.string(), color: color.optional(), ...base }),
  z.object({ do: z.literal("arrow"), id: z.string(), from: pt, to: pt, label: z.string().optional(), curve: z.number().min(-1).max(1).optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("line"), id: z.string(), from: pt, to: pt, dashed: z.boolean().optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("point"), id: z.string(), at: pt, label: z.string().optional(), color: color.optional(), ...base }),
  z.object({
    do: z.literal("number_line"),
    id: z.string(),
    from: pt,
    to: pt,
    min: z.number(),
    max: z.number(),
    marks: z.array(z.object({ value: z.number(), label: z.string().optional() })).optional(),
    ...base,
  }),
  z.object({ do: z.literal("fraction_bar"), id: z.string(), at: pt, parts: z.number().int().min(1).max(24), filled: z.number().int().min(0), width: z.number().positive().optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("percent_grid"), id: z.string(), at: pt, filled: z.number().int().min(0).max(100), size: z.number().positive().optional(), color: color.optional(), ...base }),
  z.object({
    do: z.literal("shape"),
    id: z.string(),
    kind: z.enum(["triangle", "rect", "polygon", "circle"]),
    points: z.array(pt).optional(),
    center: pt.optional(),
    r: z.number().positive().optional(),
    labels: z.array(z.string()).optional(),
    color: color.optional(),
    ...base,
  }),
  z.object({ do: z.literal("angle"), id: z.string(), at: z.tuple([pt, pt, pt]), label: z.string().optional(), color: color.optional(), ...base }),
  z.object({ do: z.literal("note"), id: z.string(), at: pt, title: z.string().optional(), text: z.string().optional(), tex: z.string().optional(), ...base }),
  z.object({ do: z.literal("mascot"), to: pt, mood: z.enum(["idle", "thinking", "pointing", "wow", "happy"]).optional(), look: pt.optional(), ...base }),
  z.object({ do: z.literal("focus"), target: z.string().optional(), at: pt.optional(), r: z.number().positive().optional(), ...base }),
  z.object({ do: z.literal("erase"), targets: z.array(z.string()), ...base }),
  // kamera: `at` — markaz, `w` × `h` — koʻrinadigan maydon (kataklarda)
  z.object({ do: z.literal("camera"), at: pt, w: z.number().positive(), h: z.number().positive().optional(), ...base }),
  z.object({
    do: z.literal("sticker"),
    id: z.string(),
    kind: z.enum(["star", "check", "warn", "question", "bulb", "trophy", "heart", "zor"]),
    at: pt,
    size: z.number().positive().optional(),
    rotate: z.number().optional(),
    ...base,
  }),
  // pitsa: `at` — markaz, `r` — radius; `colors` — har boʻlakning rangi (yoʻq boʻlsa: birinchi `filled` tasi `color`)
  z.object({
    do: z.literal("pizza"),
    id: z.string(),
    at: pt,
    r: z.number().positive().optional(),
    slices: z.number().int().min(1).max(12),
    filled: z.number().int().min(0).optional(),
    colors: z.array(color.nullable()).optional(),
    color: color.optional(),
    ...base,
  }),
  // tarozi: `at` — tayanch nuqtasi; bir xil `id` bilan qayta yozilsa — oʻsha tarozi yangilanadi (toshlar qoʻshiladi/olinadi)
  z.object({
    do: z.literal("scale"),
    id: z.string(),
    at: pt,
    left: z.array(z.string()),
    right: z.array(z.string()),
    tilt: z.number().min(-1).max(1).optional(),
    ...base,
  }),
  z.object({ do: z.literal("clear"), ...base }),
]);

/** Qadam oxiridagi savol: dars toʻxtaydi, bola javobni bosadi (video emas — jonli dars) */
export const QuizSchema = z.object({
  q: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.number().int().min(0),
  hint: z.string().optional(),
});

export const StepSchema = z.object({
  id: z.string(),
  say: z.string(),
  actions: z.array(ActionSchema),
  quiz: QuizSchema.optional(),
});

export const ScenarioSchema = z.object({
  version: z.literal(1),
  title: z.string(),
  topic: z.string(),
  grade: z.number().int().min(1).max(11).optional(),
  answer: z.string().optional(),
  steps: z.array(StepSchema).min(1),
});

export type Pt = z.infer<typeof pt>;
export type BoardColor = z.infer<typeof color>;
export type BoardSize = z.infer<typeof size>;
export type Action = z.infer<typeof ActionSchema>;
export type Do = Action["do"];
export type ActionOf<D extends Do> = Extract<Action, { do: D }>;
export type Step = z.infer<typeof StepSchema>;
export type Quiz = z.infer<typeof QuizSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type Mood = ActionOf<"mascot">["mood"] & string;

/** Doska ranglari (dizayn tizimidan: olov, choʻgʻ, oltin) */
export const INK: Record<BoardColor, string> = {
  chalk: "var(--board-ink)",
  fire: "#F2600C",
  ember: "#D93B26",
  gold: "#F5A524",
  sky: "var(--board-sky)",
  mint: "var(--board-mint)",
};

export const words = (say: string) => say.split(/\s+/).filter(Boolean);

/**
 * Ssenariyni tekshiradi (pleyer uchun yumshoq): sxema + id/target havolalari + chegaralar.
 * Qattiq tekshiruv (ustma-ust tushish, matematika, til) backend validatorida.
 */
export function checkScenario(data: unknown): { ok: true; scenario: Scenario } | { ok: false; errors: string[] } {
  const parsed = ScenarioSchema.safeParse(data);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const sc = parsed.data;
  const errors: string[] = [];
  const ids = new Set<string>();
  const inside = (p: Pt | undefined, where: string) => {
    if (p && (p[0] < WORLD.minX || p[0] > WORLD.maxX || p[1] < WORLD.minY || p[1] > WORLD.maxY)) errors.push(`${where}: koordinata doskadan tashqarida (${p.join(", ")})`);
  };
  sc.steps.forEach((st) => {
    const n = words(st.say).length;
    if (n > 40) errors.push(`${st.id}: say juda uzun (${n} soʻz)`);
    st.actions.forEach((a, ai) => {
      const where = `${st.id}.${ai} ${a.do}`;
      if ("onWord" in a && a.onWord !== undefined && a.onWord >= Math.max(n, 1)) errors.push(`${where}: onWord ${a.onWord} ≥ soʻzlar soni ${n}`);
      if ("target" in a && a.target && !ids.has(a.target)) errors.push(`${where}: "${a.target}" hali chizilmagan`);
      if (a.do === "transform" && !ids.has(a.from)) errors.push(`${where}: "${a.from}" hali chizilmagan`);
      if (a.do === "erase") a.targets.forEach((t) => !ids.has(t) && errors.push(`${where}: "${t}" hali chizilmagan`));
      for (const k of ["at", "from", "to", "center", "look"] as const) {
        const v = (a as Record<string, unknown>)[k];
        if (Array.isArray(v) && typeof v[0] === "number") inside(v as Pt, where);
      }
      if ("id" in a && a.id) {
        if (ids.has(a.id) && a.do !== "transform" && a.do !== "scale") errors.push(`${where}: id "${a.id}" takrorlandi`);
        ids.add(a.id);
      }
    });
  });
  // javob ramkaga olinadi: oxirgi ikki qadamning birida (oxirgisi "butun yoʻl" sahnasi boʻlishi mumkin)
  if (!sc.steps.slice(-2).some((st) => st.actions.some((a) => a.do === "box"))) errors.push("javob ramkaga olinmagan (oxirgi qadamlarda box yoʻq)");
  return errors.length ? { ok: false, errors } : { ok: true, scenario: sc };
}
