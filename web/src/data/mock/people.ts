import type { SchoolClass, Student, StudentStatus, Teacher, TopicId } from "../types";
import { TOPIC_IDS } from "./topics";

/** Deterministik tasodifiy sonlar: har safar bir xil mock maʼlumot */
export function rng(seed: number) {
  let s = Math.abs(Math.imul(seed | 0, 2654435761)) % 2147483647 || 11;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  next();
  next();
  return next;
}

export const NOW = Date.now();
export const DAY = 86_400_000;
export const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

export const teacher: Teacher = {
  id: "t-dilnoza",
  full_name: "Dilnoza Karimova",
  role: "teacher",
  school: "45-maktab",
  subjects: ["Matematika"],
  plan: "standard",
  checks_used: 187,
  checks_limit: 300,
  phone: "+998 90 123 45 67",
  avatar_color: "#E2462A",
};

const boys = [
  "Alisher", "Jasur", "Bobur", "Sardor", "Javohir", "Doniyor", "Shohruh", "Asilbek", "Jahongir", "Otabek",
  "Ulugʻbek", "Sherzod", "Akmal", "Islom", "Abdulloh", "Behruz", "Firdavs", "Temur", "Azizbek", "Samandar",
  "Ibrohim", "Ozodbek", "Nodir", "Sanjar", "Elyor", "Diyorbek",
];
const girls = [
  "Sevara", "Malika", "Nilufar", "Zarina", "Shahzoda", "Gulnoza", "Mohinur", "Kamola", "Sabina", "Muslima",
  "Robiya", "Oydin", "Ezoza", "Mohira", "Laylo", "Fotima", "Zilola", "Charos", "Nigora", "Durdona", "Hilola", "Sitora",
];
const surnames = [
  "Karimov", "Rahimov", "Tursunov", "Abdullayev", "Ergashev", "Qodirov", "Saidov", "Nazarov", "Xolmatov", "Mirzayev",
  "Ismoilov", "Rasulov", "Sobirov", "Hasanov", "Toshmatov", "Aliyev", "Umarov", "Normatov", "Yoʻldoshev", "Joʻrayev",
  "Murodov", "Fayzullayev", "Shukurov", "Valiyev",
];
const palette = ["#E2462A", "#F2600C", "#F5A524", "#2F9A68", "#2E7F86", "#5B8DEF", "#7B5CC4", "#C2417A", "#8A6A3B", "#3A8F5C"];

export const classes: SchoolClass[] = [
  { id: "c-7a", name: "7-A", subject: "Matematika", teacher_id: teacher.id, join_code: "7A-K4P2", student_count: 24, grade: 7, avg_score: 0, submission_rate: 0, trend: [] },
  { id: "c-8b", name: "8-B", subject: "Matematika", teacher_id: teacher.id, join_code: "8B-M9XQ", student_count: 27, grade: 8, avg_score: 0, submission_rate: 0, trend: [] },
  { id: "c-9v", name: "9-V", subject: "Matematika", teacher_id: teacher.id, join_code: "9V-T3LD", student_count: 22, grade: 9, avg_score: 0, submission_rate: 0, trend: [] },
];

const statusPlan: StudentStatus[] = ["excellent", "steady", "steady", "declining", "steady", "excellent", "inactive", "steady", "steady", "declining"];

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function makeStudent(cls: SchoolClass, i: number, r: () => number, used: Set<string>): Student {
  let name = "";
  while (!name || used.has(name)) {
    const girl = r() < 0.5;
    const first = girl ? girls[Math.floor(r() * girls.length)] : boys[Math.floor(r() * boys.length)];
    const sur = surnames[Math.floor(r() * surnames.length)];
    name = `${first} ${girl ? sur + "a" : sur}`;
  }
  used.add(name);
  const status = statusPlan[(i + cls.grade) % statusPlan.length];
  const base = { excellent: 4.7, steady: 4.0, declining: 4.2, inactive: 3.4 }[status];
  const trend = Array.from({ length: 12 }, (_, w) => {
    let v = base + (r() - 0.5) * 0.6;
    if (status === "declining") v = base - (w / 11) * 1.2 + (r() - 0.5) * 0.3;
    if (status === "excellent") v = clamp(v + w * 0.01, 2, 5);
    return Math.round(clamp(v, 2, 5) * 10) / 10;
  });
  const mastery = {} as Record<TopicId, number>;
  TOPIC_IDS.forEach((tp, k) => {
    const mBase = { excellent: 88, steady: 70, declining: 58, inactive: 45 }[status];
    let v = mBase + (r() - 0.5) * 30 - (tp === "fractions" && cls.id === "c-8b" ? 18 : 0) - (k === 4 ? 6 : 0);
    v = clamp(Math.round(v), 12, 100);
    mastery[tp] = v;
  });
  const avg = Math.round((trend.slice(-4).reduce((a, b) => a + b, 0) / 4) * 10) / 10;
  return {
    id: `s-${cls.id.slice(2)}-${i + 1}`,
    full_name: name,
    class_id: cls.id,
    avatar_color: palette[Math.floor(r() * palette.length)],
    avg_score: avg,
    streak: status === "inactive" ? 0 : Math.floor(r() * 14),
    last_active: iso(-(status === "inactive" ? 5 + r() * 6 : r() * 2) * DAY),
    last_submission_title: null,
    status,
    trend,
    mastery,
    missed_count: status === "inactive" ? 3 + Math.floor(r() * 3) : status === "declining" ? Math.floor(r() * 2) : 0,
    xp: Math.round((status === "inactive" ? 200 : 600) + r() * 1600),
  };
}

const used = new Set<string>(["Madina Yusupova"]);
export const students: Student[] = classes.flatMap((cls, ci) => {
  const r = rng(101 + ci * 37);
  return Array.from({ length: cls.student_count }, (_, i) => makeStudent(cls, i, r, used));
});

/** Demo oʻquvchi: Madina Yusupova, 8-B */
export const madina: Student = (() => {
  const idx = students.findIndex((s) => s.class_id === "c-8b");
  const s: Student = {
    ...students[idx],
    id: "s-madina",
    full_name: "Madina Yusupova",
    avatar_color: "#7B5CC4",
    status: "excellent",
    avg_score: 4.5,
    streak: 12,
    xp: 1840,
    missed_count: 0,
    trend: [3.9, 4.0, 4.2, 4.1, 4.3, 4.2, 4.4, 4.3, 4.5, 4.4, 4.6, 4.5],
    mastery: { fractions: 64, percent: 82, proportion: 88, equations: 91, powers: 76, polynomials: 70, functions: 84, triangles: 79 },
    last_active: iso(-0.1 * DAY),
  };
  students[idx] = s;
  return s;
})();

/** Dashboard uchun aniq "eʼtibor talab qiladigan" oʻquvchilar */
const special: Array<[string, Partial<Student>]> = [
  ["Alisher Tursunov", { status: "inactive", missed_count: 3, avg_score: 3.6 }],
  ["Sevara Rahimova", { status: "declining", trend: [4.6, 4.5, 4.6, 4.4, 4.3, 4.2, 4.0, 3.9, 3.7, 3.6, 3.4, 3.3], avg_score: 3.5 }],
  ["Jasur Nazarov", { status: "declining", trend: [3.8, 3.7, 3.6, 3.5, 3.6, 3.3, 3.2, 3.0, 2.8, 2.4, 2.2, 2.1], avg_score: 2.4 }],
];
special.forEach(([name, patch], k) => {
  const idx = students.findIndex((s) => s.class_id === "c-8b" && s.id !== "s-madina" && s.full_name !== name) + 2 + k * 3;
  students[idx] = { ...students[idx], ...patch, full_name: name };
});

classes.forEach((c) => {
  const list = students.filter((s) => s.class_id === c.id);
  c.avg_score = Math.round((list.reduce((a, s) => a + s.avg_score, 0) / list.length) * 10) / 10;
  c.submission_rate = Math.round((1 - list.reduce((a, s) => a + s.missed_count, 0) / (list.length * 12)) * 100) / 100;
  c.trend = Array.from({ length: 12 }, (_, w) => Math.round((list.reduce((a, s) => a + s.trend[w], 0) / list.length) * 100) / 100);
});

export const parentUser = { id: "p-onasi", full_name: "Gulnora Yusupova", role: "parent" as const };

export function studentById(id: string) {
  return students.find((s) => s.id === id);
}
export function className(id: string) {
  return classes.find((c) => c.id === id)?.name ?? "";
}
