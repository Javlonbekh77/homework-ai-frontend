/**
 * Doska dvigateli: ssenariydan istalgan paytdagi doska holatini quradi.
 *
 * Deterministik: N-qadam holati = 1…N-1 qadamlarning hamma harakatlari (animatsiyasiz) +
 * N-qadamning shu paytgacha boshlangan harakatlari. Orqaga qaytish va oldinga sakrash shunga tayanadi.
 */
import type { Action, Mood, Pt, Scenario, Step } from "../scenario";
import { words } from "../scenario";
import type { TimingSource, WordTime } from "../timing";

/** 1 katak = 40 SVG birligi */
export const CELL = 40;
export const u = (n: number) => n * CELL;

const GAP = 450; // bir vaqtga tushgan harakatlar orasidagi kichik pauza (ms)
const TAIL = 1300; // oxirgi harakat chizilib boʻlishi uchun
export const STEP_PAUSE = 800; // qadam tugagach pauza

export type StepPlan = { words: WordTime[]; triggers: number[]; duration: number };

/** Qadam rejasi: har harakat qachon boshlanadi va qadam qancha davom etadi (ms, 1× tezlik) */
export function planStep(step: Step, timing: TimingSource, voiced?: WordTime[]): StepPlan {
  const w = voiced?.length ? voiced : timing.words(step.say);
  const triggers: number[] = [];
  step.actions.forEach((a, i) => {
    const base = a.onWord !== undefined ? (w[Math.min(a.onWord, w.length - 1)]?.start ?? 0) : 0;
    triggers.push(i === 0 ? base : Math.max(base, triggers[i - 1] + GAP));
  });
  const spoken = w.length ? w[w.length - 1].end : 1200;
  const last = triggers.length ? triggers[triggers.length - 1] + TAIL : 0;
  return { words: w, triggers, duration: Math.max(spoken, last) + STEP_PAUSE };
}

export type Drawable = Exclude<Action, { do: "mascot" | "erase" | "clear" | "focus" | "camera" }>;

export type Item = {
  key: string;
  a: Drawable;
  step: number;
  /** oʻchirilgan: qaysi qadamda va qanday */
  gone?: { how: "erase" | "clear" | "replace"; step: number };
  /** transform: qayerdan uchib keladi */
  flyFrom?: Pt;
  /** tarozi kabi yangilanadigan narsa: oxirgi yangilangan qadam */
  upd?: number;
};

export type MascotState = { to: Pt; mood: Mood; look?: Pt; step: number };
export type FocusState = { target?: string; at?: Pt; r?: number } | null;
export type CameraState = { at: Pt; w: number; h: number; step: number };

/** kamerasiz (AI) darslar uchun: 24 × 16 maydon */
export const DEFAULT_CAMERA: CameraState = { at: [12, 8], w: 25, h: 17, step: -1 };

export type BoardState = {
  items: Item[];
  byId: Map<string, Item>;
  mascot: MascotState;
  focus: FocusState;
  camera: CameraState;
};

export const MASCOT_HOME: Pt = [21.2, 13.2];

const atOf = (a: Drawable): Pt | undefined => ("at" in a && Array.isArray(a.at) && typeof a.at[0] === "number" ? (a.at as Pt) : undefined);

/**
 * `upto` qadamgacha (shu qadam ham) holat; oxirgi qadamdan faqat `revealed` ta harakat.
 */
export function buildState(sc: Scenario, upto: number, revealed: number): BoardState {
  const items: Item[] = [];
  const byId = new Map<string, Item>();
  let mascot: MascotState = { to: MASCOT_HOME, mood: "idle", step: -1 };
  let focus: FocusState = null;
  // hali kamera harakati boʻlmagan boʻlsa — darsning birinchi sahnasi (boshlashdan oldin ham toʻgʻri joy koʻrinadi)
  const firstCam = sc.steps.flatMap((st) => st.actions).find((a) => a.do === "camera");
  let camera: CameraState = firstCam?.do === "camera" ? { at: firstCam.at, w: firstCam.w, h: firstCam.h ?? firstCam.w * 0.72, step: -1 } : DEFAULT_CAMERA;

  const hide = (it: Item | undefined, how: "erase" | "clear" | "replace", step: number) => {
    if (it && !it.gone) it.gone = { how, step };
  };

  for (let s = 0; s <= upto && s < sc.steps.length; s++) {
    const step = sc.steps[s];
    focus = null; // diqqat (spotlight) faqat oʻz qadamida
    const n = s === upto ? revealed : step.actions.length;
    for (let i = 0; i < n && i < step.actions.length; i++) {
      const a = step.actions[i];
      switch (a.do) {
        case "mascot":
          mascot = { to: a.to, mood: a.mood ?? mascot.mood, look: a.look, step: s };
          break;
        case "camera":
          camera = { at: a.at, w: a.w, h: a.h ?? a.w * 0.72, step: s };
          break;
        case "focus":
          focus = { target: a.target, at: a.at, r: a.r };
          break;
        case "erase":
          a.targets.forEach((t) => hide(byId.get(t), "erase", s));
          break;
        case "clear":
          items.forEach((it) => hide(it, "clear", s));
          break;
        default: {
          // tarozi: oʻsha id bilan qayta yozilsa — yangi narsa emas, mavjudi yangilanadi (animatsiya uzilmaydi)
          const old = "id" in a && a.id ? byId.get(a.id) : undefined;
          if (a.do === "scale" && old && old.a.do === "scale" && !old.gone) {
            const upd: Item = { ...old, a, upd: s };
            items[items.indexOf(old)] = upd;
            byId.set(a.id, upd);
            break;
          }
          const key = "id" in a && a.id ? a.id : `${a.do}-${s}-${i}`;
          const it: Item = { key: byId.has(key) ? `${key}~${s}-${i}` : key, a, step: s };
          if (a.do === "transform") {
            const src = byId.get(a.from);
            const srcAt = src && atOf(src.a);
            const same = !a.at || (srcAt && a.at[0] === srcAt[0] && a.at[1] === srcAt[1]);
            if (same) hide(src, "replace", s);
            it.flyFrom = srcAt;
          }
          items.push(it);
          if ("id" in a && a.id) byId.set(a.id, it);
        }
      }
    }
  }
  return { items, byId, mascot, focus, camera };
}

/** Qadamdagi harakatlardan qanchasi `t` ms gacha boshlangan */
export function revealedAt(plan: StepPlan, t: number) {
  let n = 0;
  while (n < plan.triggers.length && plan.triggers[n] <= t) n++;
  return n;
}

export const stepWords = (step: Step) => words(step.say);
