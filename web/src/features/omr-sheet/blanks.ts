/** Test sozlamalaridan chop etiladigan blanklar ro'yxati */
import type { OmrTest, Student } from "@/data/types";
import type { BlankContent } from "./drawing";
import { CURRENT_VERSION, OPTION_LETTERS } from "./layout";

export type BlankSettings = Pick<OmrTest, "id" | "title" | "class_name" | "subject" | "questions" | "options" | "variants" | "id_mode" | "shared_copies">;

export function optionLetters(o: number): string {
  return o <= 2 ? OPTION_LETTERS.slice(0, o).join(", ") : `${OPTION_LETTERS[0]}–${OPTION_LETTERS[o - 1]}`;
}

/** Ismli blankda har bir o'quvchiga, umumiyda nusxalar soniga; variantlar navbat bilan (I, II, I, II, ...) */
export function makeBlanks(s: BlankSettings, students: Student[]): BlankContent[] {
  const variantOf = (i: number) => (s.variants > 1 ? (i % s.variants) + 1 : 0);
  const base = { title: s.title, className: s.class_name, subject: s.subject };
  if (s.id_mode === "named") {
    return students.map((st, i) => ({
      ...base,
      studentName: st.full_name,
      meta: { v: CURRENT_VERSION, t: s.id, q: s.questions, o: s.options, var: variantOf(i), s: st.id, id: 0 as const },
    }));
  }
  return Array.from({ length: Math.max(1, s.shared_copies) }, (_, i) => ({
    ...base,
    studentName: null,
    meta: { v: CURRENT_VERSION, t: s.id, q: s.questions, o: s.options, var: variantOf(i), s: null, id: 1 as const },
  }));
}

/** Kalit qatorini kerakli uzunlikka keltirish ("-" = kiritilmagan) */
export function normalizeKey(key: string | undefined, q: number, o: number): string {
  const allowed = OPTION_LETTERS.slice(0, o);
  return Array.from({ length: q }, (_, i) => {
    const ch = (key ?? "")[i]?.toUpperCase() ?? "-";
    return (allowed as readonly string[]).includes(ch) ? ch : "-";
  }).join("");
}

export function keyFilled(key: string): number {
  return [...key].filter((c) => c !== "-").length;
}

export function keysComplete(t: Pick<OmrTest, "keys" | "questions" | "options" | "variants">): boolean {
  return Array.from({ length: t.variants }, (_, i) => normalizeKey(t.keys[i], t.questions, t.options)).every((k) => keyFilled(k) === t.questions);
}

export function missingKeyCount(t: Pick<OmrTest, "keys" | "questions" | "options" | "variants">): number {
  return Array.from({ length: t.variants }, (_, i) => t.questions - keyFilled(normalizeKey(t.keys[i], t.questions, t.options))).reduce((a, b) => a + b, 0);
}
