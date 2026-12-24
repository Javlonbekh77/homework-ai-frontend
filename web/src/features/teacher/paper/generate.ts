/** Savollar bazasidagi qoliplardan qogʻoz test tuzish: har variantda sonlar boshqacha, A–D javoblari aralash */
import { buildQuestion, templateCount } from "@/data/mock/questions";
import type { AnswerProblem, Difficulty, PaperQuestion, Question, TopicId } from "@/data/types";
import { OPTIONS } from "../tasks/taskStore";

const rnd = (n: number) => Math.floor(Math.random() * n);
const seed = () => rnd(1e9);

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** LaTeX javob → oddiy matn: tekshiruvchi va eni hisoblash uchun ("$\frac{5}{6}$" → "5/6") */
export function plain(s: string): string {
  return s
    .replace(/\$/g, "")
    .replace(/(\d)\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1 $2/$3")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√$1")
    .replace(/\^\\circ/g, "°")
    .replace(/\\pm\s*/g, "±")
    .replace(/\\cdot/g, "·")
    .replace(/\\left|\\right/g, "")
    .replace(/\\[ ,;]/g, " ")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tekshirish uchun yakuniy javob: "x_1 = 2, x_2 = 3" → "2; 3" */
export function keyAnswer(s: string): string {
  const p = plain(s);
  const roots = [...p.matchAll(/x_\d\s*=\s*([^,;]+)/g)].map((x) => x[1].trim());
  return (roots.length ? roots.join("; ") : p.replace(/^±(\d+)$/, "$1; -$1").replace(/^x = ±(\d+)$/, "$1; -$1")).replace(/°$/, "");
}

/** Bir xil javobning turli yozuvi (ildizlar oʻrni almashgan) bitta hisoblanadi */
function same(s: string) {
  const p = plain(s).toLowerCase().replace(/\s/g, "");
  return /x_1/.test(p) ? keyAnswer(s).split("; ").sort().join(";") : p;
}

/** 3 ta notoʻgʻri javob: shu turdagi savolning boshqa sonlardagi javoblari, yetmasa — yaqin sonlar */
function wrongs(answer: string, src?: PaperQuestion["src"]): string[] {
  const seen = new Set([same(answer)]);
  const out: string[] = [];
  const add = (x: string) => {
    if (out.length < 3 && !seen.has(same(x))) {
      seen.add(same(x));
      out.push(x);
    }
  };
  if (src) for (let i = 0; i < 40 && out.length < 3; i++) add(buildQuestion(src.topic, src.idx, seed()).answer);
  const num = answer.match(/\d+(?!.*\d)/); // oxirgi son
  if (num) {
    const n = Number(num[0]);
    const step = n >= 40 ? Math.round(n / 40) * 10 : 1;
    for (const d of shuffle([1, -1, 2, -2, 3])) if (n + d * step > 0) add(answer.slice(0, num.index) + (n + d * step) + answer.slice(num.index! + num[0].length));
  }
  return out;
}

function withOptions(q: PaperQuestion): PaperQuestion {
  const all = q.options ?? [q.answer, ...wrongs(q.answer, q.src)];
  const options = shuffle(all);
  return { ...q, options, correct: options.indexOf(q.answer) };
}

const make = (topic: TopicId, idx: number): PaperQuestion => {
  const q = buildQuestion(topic, idx, seed());
  return { text: q.text, answer: q.answer, src: { topic, idx } };
};

/** Bir savolning keyingi variant uchun nusxasi: qolipdan boʻlsa boshqa sonlar, oʻqituvchining oʻz savoli boʻlsa faqat javoblar oʻrni */
function vary(q: PaperQuestion, avoid: Set<string>, test: boolean): PaperQuestion {
  if (q.src) {
    for (let i = 0; i < 12; i++) {
      const n = make(q.src.topic, q.src.idx);
      if (!avoid.has(n.text)) return test ? withOptions(n) : n;
    }
  }
  return test ? withOptions(q) : q;
}

export function toVariants(base: PaperQuestion[], versions: number, test: boolean): PaperQuestion[][] {
  const out = [base.map((q) => (test ? (q.options ? q : withOptions(q)) : { ...q, options: undefined, correct: undefined }))];
  for (let v = 1; v < versions; v++) {
    const used = new Set(out.flat().map((q) => q.text));
    out.push(out[0].map((q) => {
      const n = vary(q, used, test);
      used.add(n.text);
      return n;
    }));
  }
  return out;
}

function pool(topics: TopicId[], level: 0 | Difficulty) {
  return topics.map((topic) => shuffle(Array.from({ length: templateCount(topic) }, (_, idx) => idx).filter((idx) => !level || buildQuestion(topic, idx, 1).difficulty === level)).map((idx) => ({ topic, idx })));
}

/** Mavzular navbat bilan; qoliplar tugasa boshqa sonlar bilan takrorlanadi */
export function pick(topics: TopicId[], level: 0 | Difficulty, count: number, avoid: string[] = []): PaperQuestion[] {
  const seen = new Set(avoid);
  const out: PaperQuestion[] = [];
  const pools = pool(topics, level).filter((p) => p.length);
  for (let i = 0; pools.length && out.length < count && i < count * 20; i++) {
    const p = pools[i % pools.length];
    const { topic, idx } = p[Math.floor(i / pools.length) % p.length];
    const q = make(topic, idx);
    if (!seen.has(q.text)) {
      seen.add(q.text);
      out.push(q);
    }
  }
  return out;
}

export function fromBank(q: Question): PaperQuestion {
  const m = /^q-([a-z]+)-(\d+)-/.exec(q.id);
  return { text: q.text, answer: q.answer, src: m ? { topic: m[1] as TopicId, idx: Number(m[2]) } : undefined };
}

export const letterKey = (qs: PaperQuestion[]) => Object.fromEntries(qs.map((q, i) => [String(i + 1), OPTIONS[q.correct ?? 0]]));

/** Oʻquvchiga yuborish va tekshirish uchun misollar roʻyxati */
export function toProblems(qs: PaperQuestion[]): AnswerProblem[] {
  return qs.map((q, i) => ({
    problem_number: String(i + 1),
    problem_text: q.options ? `${q.text}\n${q.options.map((o, k) => `${OPTIONS[k]}) ${o}`).join("\n")}` : q.text,
    correct_answer: q.options ? OPTIONS[q.correct ?? 0] : keyAnswer(q.answer),
    solution_steps: [], unreadable_parts: [], confidence: 1, approved: true,
  }));
}

export const checkKey = (qs: PaperQuestion[]) =>
  qs.some((q) => q.options) ? letterKey(qs) : toProblems(qs).map(({ problem_number, correct_answer }) => ({ problem_number, correct_answer }));
