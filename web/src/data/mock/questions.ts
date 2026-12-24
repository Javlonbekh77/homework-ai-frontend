import type { Difficulty, Question, TopicId } from "../types";
import { rng } from "./people";

/** Savollar banki: 8 mavzu × 8 savol = 64 ta, formulalar KaTeX formatida */

type Tpl = { skill: string; d: Difficulty; make: (r: () => number) => { text: string; answer: string; params: Record<string, number> } };
const n = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const frac = (p: number, q: number) => {
  const g = gcd(p, q);
  const [a, b] = [p / g, q / g];
  return b === 1 ? `${a}` : `\\frac{${a}}{${b}}`;
};

const templates: Record<TopicId, Tpl[]> = {
  fractions: [
    { skill: "fr-add", d: 1, make: (r) => { const a = n(r, 1, 4), b = n(r, 5, 9), c = n(r, 1, 4); return { text: `Hisoblang: $\\frac{${a}}{${b}} + \\frac{${c}}{${b}}$`, answer: `$${frac(a + c, b)}$`, params: { a, b, c } }; } },
    { skill: "fr-add", d: 2, make: (r) => { const a = n(r, 1, 3), b = n(r, 3, 5), c = n(r, 1, 4), d = n(r, 6, 8); return { text: `Hisoblang: $\\frac{${a}}{${b}} + \\frac{${c}}{${d}}$`, answer: `$${frac(a * d + c * b, b * d)}$`, params: { a, b, c, d } }; } },
    { skill: "fr-mul", d: 1, make: (r) => { const a = n(r, 1, 5), b = n(r, 6, 9), c = n(r, 2, 5), d = n(r, 3, 7); return { text: `Koʻpaytiring: $\\frac{${a}}{${b}} \\cdot \\frac{${c}}{${d}}$`, answer: `$${frac(a * c, b * d)}$`, params: { a, b, c, d } }; } },
    { skill: "fr-mul", d: 2, make: (r) => { const a = n(r, 2, 5), b = n(r, a + 1, 9), c = n(r, 2, 7), d = n(r, c + 1, 9); return { text: `Boʻling: $\\frac{${a}}{${b}} : \\frac{${c}}{${d}}$`, answer: `$${frac(a * d, b * c)}$`, params: { a, b, c, d } }; } },
    { skill: "fr-red", d: 1, make: (r) => { const k = n(r, 2, 6), a = n(r, 1, 5), b = n(r, 6, 11); return { text: `Kasrni qisqartiring: $\\frac{${a * k}}{${b * k}}$`, answer: `$${frac(a, b)}$`, params: { k, a, b } }; } },
    { skill: "fr-add", d: 3, make: (r) => { const a = n(r, 2, 4), b = n(r, 1, 3), c = n(r, 4, 6); return { text: `Hisoblang: $${a}\\frac{${b}}{${c}} - 1\\frac{${c - 1}}{${c}}$`, answer: `$${frac((a * c + b) - (c + c - 1), c)}$`, params: { a, b, c } }; } },
    { skill: "fr-mul", d: 3, make: (r) => { const a = n(r, 2, 5), b = n(r, 3, 6); return { text: `Oʻquvchi kitobning $\\frac{${a}}{${a + b}}$ qismini oʻqidi. Kitob ${(a + b) * 20} bet boʻlsa, necha bet oʻqigan?`, answer: `${a * 20}`, params: { a, b } }; } },
    { skill: "fr-red", d: 2, make: (r) => { const a = n(r, 2, 9); return { text: `Tenglikni toʻldiring: $\\frac{${a}}{${a + 3}} = \\frac{?}{${(a + 3) * 4}}$`, answer: `${a * 4}`, params: { a } }; } },
  ],
  percent: [
    { skill: "pc-find", d: 1, make: (r) => { const p = n(r, 1, 9) * 5, x = n(r, 2, 12) * 20; return { text: `${x} ning ${p}% ini toping.`, answer: `${(x * p) / 100}`, params: { p, x } }; } },
    { skill: "pc-find", d: 2, make: (r) => { const p = n(r, 2, 8) * 5, y = n(r, 2, 9) * 10; return { text: `Qaysi sonning ${p}% i ${(y * p) / 100} ga teng?`, answer: `${y}`, params: { p, y } }; } },
    { skill: "pc-word", d: 2, make: (r) => { const price = n(r, 4, 12) * 10000, p = n(r, 1, 4) * 10; return { text: `Koʻylak ${price.toLocaleString("ru-RU")} soʻm turardi. Narxi ${p}% ga tushirildi. Yangi narx qancha?`, answer: `${(price * (100 - p)) / 100} soʻm`, params: { price, p } }; } },
    { skill: "pc-word", d: 3, make: (r) => { const a = n(r, 2, 6) * 100; return { text: `Bank omonatiga ${a} ming soʻm qoʻyildi. Yillik 20% bilan 2 yildan keyin qancha boʻladi?`, answer: `${a * 1.44} ming soʻm`, params: { a } }; } },
    { skill: "pc-find", d: 1, make: (r) => { const a = n(r, 1, 9) * 10, b = [100, 200, 400, 500][n(r, 0, 3)]; return { text: `${a} soni ${b} ning necha foizi?`, answer: `${(a / b) * 100}%`, params: { a, b } }; } },
    { skill: "pc-word", d: 2, make: (r) => { const total = n(r, 2, 4) * 25; return { text: `Sinfda ${total} oʻquvchi bor, ulardan 40% qizlar. Oʻgʻil bolalar nechta?`, answer: `${total * 0.6}`, params: { total } }; } },
    { skill: "pc-find", d: 2, make: (r) => { const x = n(r, 2, 8) * 50; return { text: `$${x}$ sonini $15\\%$ ga oshiring.`, answer: `${x * 1.15}`, params: { x } }; } },
    { skill: "pc-word", d: 3, make: (r) => { const a = n(r, 3, 6) * 20; return { text: `Narx avval 25% ga oshirildi, soʻng 20% ga kamaytirildi. Boshlangʻich narx ${a} boʻlsa, oxirgi narx qancha?`, answer: `${a}`, params: { a } }; } },
  ],
  proportion: [
    { skill: "pr-basic", d: 1, make: (r) => { const a = n(r, 2, 6), b = n(r, 3, 9), k = n(r, 2, 5); return { text: `Proporsiyadan $x$ ni toping: $\\frac{${a}}{${b}} = \\frac{x}{${b * k}}$`, answer: `$x = ${a * k}$`, params: { a, b, k } }; } },
    { skill: "pr-basic", d: 2, make: (r) => { const a = n(r, 2, 8), k = n(r, 2, 4); return { text: `$x : ${a * k} = ${a} : ${a * 2}$ boʻlsa, $x$ ni toping.`, answer: `$x = ${(a * k) / 2}$`, params: { a, k } }; } },
    { skill: "pr-word", d: 2, make: (r) => { const kg = n(r, 2, 5), sum = n(r, 2, 6) * 6000; return { text: `${kg} kg olma ${(kg * sum).toLocaleString("ru-RU")} soʻm turadi. ${kg + 3} kg olma qancha turadi?`, answer: `${((kg + 3) * sum).toLocaleString("ru-RU")} soʻm`, params: { kg, sum } }; } },
    { skill: "pr-word", d: 3, make: (r) => { const w = n(r, 3, 6), d = n(r, 6, 12); return { text: `${w} ishchi ishni ${d * 2} kunda bajaradi. ${w * 2} ishchi uni necha kunda bajaradi?`, answer: `${d}`, params: { w, d } }; } },
    { skill: "pr-basic", d: 1, make: (r) => { const a = n(r, 2, 9); return { text: `$\\frac{${a}}{x} = \\frac{${a * 3}}{12}$ tenglikdan $x$ ni toping.`, answer: `$x = 4$`, params: { a } }; } },
    { skill: "pr-word", d: 1, make: (r) => { const s = n(r, 4, 9) * 10; return { text: `Mashina 2 soatda ${s * 2} km yuradi. 5 soatda necha km yuradi?`, answer: `${s * 5} km`, params: { s } }; } },
    { skill: "pr-word", d: 2, make: (r) => { const m = n(r, 2, 5); return { text: `Xaritada 1 sm ${m} km ga teng. Ikki shahar orasi xaritada 7 sm. Haqiqiy masofa qancha?`, answer: `${m * 7} km`, params: { m } }; } },
    { skill: "pr-basic", d: 3, make: (r) => { const a = n(r, 2, 5); return { text: `$\\frac{x+${a}}{${a + 1}} = \\frac{x-1}{${a}}$ proporsiyani yeching.`, answer: `$x = ${a * a + a + 1}$`, params: { a } }; } },
  ],
  equations: [
    { skill: "eq-lin", d: 1, make: (r) => { const a = n(r, 2, 9), x = n(r, 1, 12); return { text: `Tenglamani yeching: $${a}x = ${a * x}$`, answer: `$x = ${x}$`, params: { a, x } }; } },
    { skill: "eq-lin", d: 1, make: (r) => { const b = n(r, 3, 15), x = n(r, 2, 20); return { text: `Tenglamani yeching: $x + ${b} = ${x + b}$`, answer: `$x = ${x}$`, params: { b, x } }; } },
    { skill: "eq-lin", d: 2, make: (r) => { const a = n(r, 2, 6), b = n(r, 1, 9), x = n(r, 1, 9); return { text: `Tenglamani yeching: $${a}x - ${b} = ${a * x - b}$`, answer: `$x = ${x}$`, params: { a, b, x } }; } },
    { skill: "eq-lin", d: 2, make: (r) => { const x = n(r, 1, 8); return { text: `Tenglamani yeching: $3(x - 2) = 2x + ${x - 6}$`, answer: `$x = ${x}$`, params: { x } }; } },
    { skill: "eq-quad", d: 2, make: (r) => { const a = n(r, 2, 9); return { text: `Tenglamani yeching: $x^2 = ${a * a}$`, answer: `$x = \\pm ${a}$`, params: { a } }; } },
    { skill: "eq-quad", d: 3, make: (r) => { const p = n(r, 1, 5), q = n(r, 2, 6); return { text: `Tenglamani yeching: $x^2 - ${p + q}x + ${p * q} = 0$`, answer: `$x_1 = ${p},\\ x_2 = ${q}$`, params: { p, q } }; } },
    { skill: "eq-lin", d: 3, make: (r) => { const x = n(r, 2, 9) * 2; return { text: `$\\frac{x}{2} + \\frac{x}{4} = ${(x * 3) / 4}$ tenglamani yeching.`, answer: `$x = ${x}$`, params: { x } }; } },
    { skill: "eq-quad", d: 2, make: (r) => { const a = n(r, 2, 7); return { text: `Tenglamani yeching: $x^2 - ${a}x = 0$`, answer: `$x_1 = 0,\\ x_2 = ${a}$`, params: { a } }; } },
  ],
  powers: [
    { skill: "pw-rules", d: 1, make: (r) => { const a = n(r, 2, 5), m = n(r, 2, 4), k = n(r, 2, 4); return { text: `Soddalashtiring: $${a}^{${m}} \\cdot ${a}^{${k}}$`, answer: `$${a}^{${m + k}}$`, params: { a, m, k } }; } },
    { skill: "pw-rules", d: 1, make: (r) => { const m = n(r, 6, 9), k = n(r, 2, 5); return { text: `Soddalashtiring: $x^{${m}} : x^{${k}}$`, answer: `$x^{${m - k}}$`, params: { m, k } }; } },
    { skill: "pw-rules", d: 2, make: (r) => { const m = n(r, 2, 4), k = n(r, 2, 3); return { text: `Soddalashtiring: $(a^{${m}})^{${k}}$`, answer: `$a^{${m * k}}$`, params: { m, k } }; } },
    { skill: "pw-neg", d: 2, make: (r) => { const a = n(r, 2, 5); return { text: `Hisoblang: $${a}^{-2}$`, answer: `$\\frac{1}{${a * a}}$`, params: { a } }; } },
    { skill: "pw-rules", d: 1, make: (r) => { const a = n(r, 2, 4); return { text: `Hisoblang: $${a}^{3}$`, answer: `${a ** 3}`, params: { a } }; } },
    { skill: "pw-neg", d: 3, make: (r) => { const a = n(r, 2, 3); return { text: `Hisoblang: $\\left(\\frac{1}{${a}}\\right)^{-3} + ${a}^0$`, answer: `${a ** 3 + 1}`, params: { a } }; } },
    { skill: "pw-rules", d: 2, make: (r) => { const a = n(r, 2, 3); return { text: `Hisoblang: $\\frac{${a}^{7} \\cdot ${a}^{2}}{${a}^{6}}$`, answer: `${a ** 3}`, params: { a } }; } },
    { skill: "pw-rules", d: 3, make: (r) => { const k = n(r, 2, 4); return { text: `Soddalashtiring: $(2x^{${k}})^3 \\cdot x$`, answer: `$8x^{${k * 3 + 1}}$`, params: { k } }; } },
  ],
  polynomials: [
    { skill: "pl-mul", d: 1, make: (r) => { const a = n(r, 2, 6), b = n(r, 1, 9); return { text: `Koʻpaytiring: $${a}(x + ${b})$`, answer: `$${a}x + ${a * b}$`, params: { a, b } }; } },
    { skill: "pl-mul", d: 2, make: (r) => { const a = n(r, 1, 5), b = n(r, 1, 6); return { text: `Koʻpaytiring: $(x + ${a})(x + ${b})$`, answer: `$x^2 + ${a + b}x + ${a * b}$`, params: { a, b } }; } },
    { skill: "pl-fsu", d: 2, make: (r) => { const a = n(r, 2, 7); return { text: `Qisqa koʻpaytirish formulasi bilan: $(x + ${a})^2$`, answer: `$x^2 + ${2 * a}x + ${a * a}$`, params: { a } }; } },
    { skill: "pl-fsu", d: 2, make: (r) => { const a = n(r, 2, 9); return { text: `Koʻpaytuvchilarga ajrating: $x^2 - ${a * a}$`, answer: `$(x - ${a})(x + ${a})$`, params: { a } }; } },
    { skill: "pl-mul", d: 1, make: (r) => { const a = n(r, 2, 5); return { text: `Oʻxshash hadlarni ixchamlang: $${a}x + 3x - ${a - 1}x$`, answer: `$4x$`, params: { a } }; } },
    { skill: "pl-fsu", d: 3, make: (r) => { const a = n(r, 2, 5); return { text: `Hisoblang: $${a * 10 + 1}^2 - ${a * 10 - 1}^2$`, answer: `${4 * a * 10}`, params: { a } }; } },
    { skill: "pl-mul", d: 3, make: (r) => { const a = n(r, 2, 4); return { text: `Soddalashtiring: $(x - ${a})(x + ${a}) - x(x - 1)$`, answer: `$x - ${a * a}$`, params: { a } }; } },
    { skill: "pl-fsu", d: 1, make: (r) => { const a = n(r, 2, 6); return { text: `Koʻpaytiring: $(x - ${a})^2$`, answer: `$x^2 - ${2 * a}x + ${a * a}$`, params: { a } }; } },
  ],
  functions: [
    { skill: "fn-val", d: 1, make: (r) => { const k = n(r, 2, 5), b = n(r, 1, 9), x = n(r, 1, 6); return { text: `$y = ${k}x + ${b}$ funksiya uchun $x = ${x}$ da $y$ ni toping.`, answer: `$y = ${k * x + b}$`, params: { k, b, x } }; } },
    { skill: "fn-lin", d: 2, make: (r) => { const k = n(r, 2, 4), b = n(r, 1, 6); return { text: `$y = ${k}x - ${b * k}$ grafigi $Ox$ oʻqini qaysi nuqtada kesadi?`, answer: `$(${b};\\ 0)$`, params: { k, b } }; } },
    { skill: "fn-lin", d: 1, make: (r) => { const k = n(r, 2, 7); return { text: `$y = ${k}x + 1$ funksiyaning burchak koeffitsiyenti nechaga teng?`, answer: `${k}`, params: { k } }; } },
    { skill: "fn-val", d: 2, make: (r) => { const a = n(r, 1, 4); return { text: `$f(x) = x^2 - ${a}x$ boʻlsa, $f(${a + 2})$ ni toping.`, answer: `${(a + 2) ** 2 - a * (a + 2)}`, params: { a } }; } },
    { skill: "fn-lin", d: 3, make: (r) => { const k = n(r, 2, 4); return { text: `$(1;\\ ${k + 3})$ va $(3;\\ ${3 * k + 3})$ nuqtalardan oʻtuvchi toʻgʻri chiziq tenglamasini yozing.`, answer: `$y = ${k}x + 3$`, params: { k } }; } },
    { skill: "fn-val", d: 1, make: (r) => { const x = [2, 3, 4, 6, 8, 12][n(r, 0, 5)]; return { text: `$y = \\frac{24}{x}$ funksiya uchun $x = ${x}$ da $y$ ni toping.`, answer: `${Math.round((24 / x) * 100) / 100}`, params: { x } }; } },
    { skill: "fn-lin", d: 2, make: (r) => { const b = n(r, 2, 9); return { text: `$y = -2x + ${b}$ grafigi $Oy$ oʻqini qaysi nuqtada kesadi?`, answer: `$(0;\\ ${b})$`, params: { b } }; } },
    { skill: "fn-val", d: 3, make: (r) => { const x = n(r, 3, 14); return { text: `$y = 3x - 4$ funksiya qiymati ${3 * x - 4} ga teng boʻlsa, $x$ ni toping.`, answer: `$x = ${x}$`, params: { x } }; } },
  ],
  triangles: [
    { skill: "tr-angle", d: 1, make: (r) => { const a = n(r, 30, 70), b = n(r, 20, 60); return { text: `Uchburchakning ikki burchagi $${a}^\\circ$ va $${b}^\\circ$. Uchinchi burchakni toping.`, answer: `$${180 - a - b}^\\circ$`, params: { a, b } }; } },
    { skill: "tr-pyth", d: 1, make: (r) => { const k = n(r, 1, 4); return { text: `Toʻgʻri burchakli uchburchak katetlari ${3 * k} va ${4 * k}. Gipotenuzani toping.`, answer: `${5 * k}`, params: { k } }; } },
    { skill: "tr-pyth", d: 2, make: (r) => { const k = n(r, 1, 3); return { text: `Gipotenuza ${13 * k}, bir kateti ${5 * k}. Ikkinchi katetni toping.`, answer: `${12 * k}`, params: { k } }; } },
    { skill: "tr-angle", d: 2, make: (r) => { const a = n(r, 30, 80); return { text: `Teng yonli uchburchakning uchidagi burchagi $${a * 2 - 20 > 0 ? a : 40}^\\circ$. Asosidagi burchaklarni toping.`, answer: `$${(180 - (a * 2 - 20 > 0 ? a : 40)) / 2}^\\circ$`, params: { a } }; } },
    { skill: "tr-angle", d: 1, make: () => ({ text: `Teng tomonli uchburchakning har bir burchagi necha gradus?`, answer: `$60^\\circ$`, params: {} }) },
    { skill: "tr-pyth", d: 3, make: (r) => { const a = n(r, 2, 6); return { text: `Kvadratning tomoni ${a}. Uning diagonalini toping.`, answer: `$${a}\\sqrt{2}$`, params: { a } }; } },
    { skill: "tr-angle", d: 3, make: (r) => { const a = n(r, 100, 140); return { text: `Uchburchakning tashqi burchagi $${a}^\\circ$, unga qoʻshni boʻlmagan ichki burchaklardan biri $${a - 60}^\\circ$. Ikkinchisini toping.`, answer: `$60^\\circ$`, params: { a } }; } },
    { skill: "tr-pyth", d: 2, make: (r) => { const k = n(r, 1, 3); return { text: `Toʻgʻri toʻrtburchakning tomonlari ${6 * k} va ${8 * k}. Diagonalini toping.`, answer: `${10 * k}`, params: { k } }; } },
  ],
};

export function buildQuestion(topic: TopicId, idx: number, seed: number, grade = 8): Question {
  const tpl = templates[topic][idx % templates[topic].length];
  const r = rng(seed);
  const { text, answer: raw, params } = tpl.make(r);
  const answer = raw.replace(/\d+\.\d{5,}/g, (x) => String(Number(Number(x).toFixed(2)))); // 114.99999999999999 → 115
  return {
    id: `q-${topic}-${idx}-${seed}`,
    subject_id: "Matematika",
    grade,
    topic_id: topic,
    skill_id: tpl.skill,
    text,
    answer,
    difficulty: tpl.d,
    used_count: Math.floor(r() * 40),
    status: r() < 0.82 ? "approved" : "draft",
    parameters: params,
  };
}

export function templateCount(topic: TopicId) {
  return templates[topic].length;
}

export const questions: Question[] = (Object.keys(templates) as TopicId[]).flatMap((topic, ti) =>
  templates[topic].map((_, i) => buildQuestion(topic, i, 1000 + ti * 50 + i)),
);
