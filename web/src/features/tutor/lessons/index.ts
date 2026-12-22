/**
 * Uchqun doskasining ikki asosiy darsi — qoʻlda, sahnama-sahna yozilgan.
 * Ssenariylar JSON'da: ovoz skripti (scripts/tutor-voice.mjs) ham ularni shu yerdan oʻqiydi.
 */
import { checkScenario, type Scenario } from "../scenario";
import kasrlar from "./kasrlar.json";
import tenglama from "./tenglama.json";

export type LessonInfo = {
  id: string;
  scenario: Scenario;
  /** bosh sahifadagi kartochka */
  headline: string;
  sub: string;
  art: "pizza" | "scale";
  tint: string;
};

function load(data: unknown, id: string): Scenario {
  const r = checkScenario(data);
  if (!r.ok) {
    console.error(`[doska] ${id} ssenariysida xato:`, r.errors);
    return data as Scenario;
  }
  return r.scenario;
}

export const LESSONS: LessonInfo[] = [
  {
    id: "kasrlar",
    scenario: load(kasrlar, "kasrlar"),
    headline: "Kasrlarni qoʻshish",
    sub: "½ + ⅓ — pitsa boʻlaklari bilan",
    art: "pizza",
    tint: "#F2600C",
  },
  {
    id: "tenglama",
    scenario: load(tenglama, "tenglama"),
    headline: "Tenglamani yechish",
    sub: "3x + 5 = 20 — tarozi bilan",
    art: "scale",
    tint: "#7CC4FF",
  },
];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
