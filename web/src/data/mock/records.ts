import type {
  ActivityItem,
  AppNotification,
  BackgroundJob,
  EvaluatedProblem,
  GradebookCell,
  Homework,
  HomeworkKind,
  PaymentRecord,
  Submission,
  TopicId,
  UncertainReviewItem,
} from "../types";
import { classes, DAY, iso, madina, rng, students, teacher } from "./people";
import { TOPIC_IDS, topicName } from "./topics";
import { buildQuestion, templateCount } from "./questions";

const kinds: HomeworkKind[] = ["homework", "homework", "test", "homework", "control", "homework"];
const kindTitle: Record<HomeworkKind, string> = {
  homework: "Uy vazifasi",
  test: "Test",
  control: "Nazorat ishi",
  dictation: "Diktant",
};

/** 12 haftalik vazifalar tarixi + yaqin 7 kunlik muddatlar */
export const homeworks: Homework[] = classes.flatMap((cls, ci) => {
  const r = rng(500 + ci);
  const past: Homework[] = Array.from({ length: 12 }, (_, w) => {
    const topic = TOPIC_IDS[Math.floor(w / 1.5) % TOPIC_IDS.length];
    const kind = kinds[w % kinds.length];
    const created = -(12 - w) * 7 * DAY;
    return {
      id: `hw-${cls.id}-${w}`,
      class_id: cls.id,
      target_class_name: cls.name,
      teacher_id: teacher.id,
      teacher_name: teacher.full_name,
      title: `${topicName(topic)}: ${kindTitle[kind].toLowerCase()}`,
      description: "Darslikdagi misollarni daftarga yechib, rasmga olib yuboring.",
      subject: "Matematika",
      kind,
      topic_id: topic,
      status: "published",
      workflow_status: "checked",
      approved_answer_key: null,
      answer_key_approved: true,
      max_score: 5,
      deadline: iso(created + 3 * DAY),
      allow_resubmission: true,
      created_at: iso(created),
      published_at: iso(created),
      assigned_count: cls.student_count,
      submitted_count: Math.round(cls.student_count * (0.78 + r() * 0.2)),
      avg_score: Math.round((cls.trend[w] ?? 4) * 10) / 10,
    };
  });
  const upcomingTopics: TopicId[] = ["fractions", "percent", "equations"];
  const upcoming: Homework[] = upcomingTopics.slice(0, ci === 1 ? 3 : 2).map((topic, k) => ({
    id: `hw-${cls.id}-up${k}`,
    class_id: cls.id,
    target_class_name: cls.name,
    teacher_id: teacher.id,
    teacher_name: teacher.full_name,
    title: k === 0 ? `${topicName(topic)}ni qoʻshish va ayirish` : `${topicName(topic)}: ${k === 2 ? "test" : "uy vazifasi"}`,
    description: k === 0 ? "142–148-misollar. Har bir misolni yechim bilan yozing, javobni ramkaga oling." : "Darslikning 56-betidagi misollar.",
    subject: "Matematika",
    kind: k === 2 ? "test" : "homework",
    topic_id: topic,
    status: "published",
    workflow_status: "published",
    approved_answer_key: {
      problems: Array.from({ length: k === 2 ? 8 : 6 }, (_, i) => {
        const q = buildQuestion(topic, i % templateCount(topic), 900 + ci * 50 + k * 10 + i);
        return { problem_number: String((k === 0 ? 142 : 1) + i), problem_text: q.text, correct_answer: q.answer, solution_steps: [], unreadable_parts: [], confidence: 0.98, approved: true };
      }),
    },
    answer_key_approved: true,
    max_score: 5,
    deadline: iso((k * 2 + 1) * DAY + (ci + 1) * 3_600_000),
    allow_resubmission: true,
    created_at: iso(-DAY),
    published_at: iso(-DAY),
    assigned_count: cls.student_count,
    submitted_count: Math.round(cls.student_count * [0.55, 0.3, 0.1][k]),
    avg_score: null,
  }));
  return [...past, ...upcoming];
});

/** Jurnal: oʻquvchilar × vazifalar */
export const gradebook: GradebookCell[] = students.flatMap((s) => {
  const r = rng(s.id.split("").reduce((a, c) => a + c.charCodeAt(0), 0));
  const hws = homeworks.filter((h) => h.class_id === s.class_id && h.workflow_status === "checked");
  return hws.map((h, w) => {
    const missing = s.status === "inactive" ? r() < 0.35 : s.status === "declining" ? r() < 0.1 : r() < 0.03;
    const late = !missing && r() < 0.08;
    const raw = s.trend[w] + (r() - 0.5) * 1.2;
    return { homework_id: h.id, student_id: s.id, score: missing ? null : Math.max(2, Math.min(5, Math.round(raw))), late, missing };
  });
});

const sampleProblems: Array<[string, string, string, string]> = [
  ["1.", "3/4 + 1/8", "7/8", "7/8"],
  ["2.", "25% · 80", "20", "20"],
  ["3.", "2/3 + 1/5", "13/15", "3/8"],
  ["4.", "x + 7 = 12", "5", "5"],
  ["5.", "5/6 − 1/3", "1/2", "1/2"],
];

export function makeProblems(seed: number, score: number): EvaluatedProblem[] {
  const r = rng(seed);
  const wrong = Math.max(0, 5 - score);
  return sampleProblems.map(([num, expr, expected, studentAns], i) => {
    const isWrong = i === 2 ? wrong > 0 : i === 4 ? wrong > 1 : i === 1 ? wrong > 2 : false;
    const uncertain = !isWrong && r() < 0.08;
    return {
      problem_number: num.replace(".", ""),
      expected_answer: expected,
      student_answer: isWrong ? (i === 2 ? studentAns : "2/3") : expected,
      student_steps: [`${expr} = ${isWrong ? (i === 2 ? studentAns : "2/3") : expected}`],
      status: isWrong ? "incorrect" : uncertain ? "uncertain" : "correct",
      errors: isWrong
        ? [
            {
              step: i === 2 ? "= (2+1)/(3+5)" : "Hisoblashda",
              description: i === 2 ? "Maxrajlar qoʻshib yuborilgan. Kasrlarni qoʻshishda maxrajlar umumiy maxrajga keltiriladi." : "Ayirishda umumiy maxraj notoʻgʻri tanlangan.",
              suggestion: "Avval umumiy maxrajni toping: 15. Keyin suratlarni moslab qoʻshing.",
            },
          ]
        : [],
      unreadable_parts: uncertain ? ["oxirgi raqam"] : [],
      feedback: isWrong ? "Maxrajga eʼtibor bering." : "Toʻgʻri!",
      confidence: uncertain ? 0.52 : 0.93,
    };
  });
}

/** Oʻquvchilar topshirgan ishlar (har bir oʻquvchi uchun oxirgi 6 ta) */
export function submissionsFor(studentId: string): Submission[] {
  const s = students.find((x) => x.id === studentId);
  if (!s) return [];
  const cells = gradebook.filter((g) => g.student_id === studentId && !g.missing).slice(-6).reverse();
  return cells.map((c, i) => {
    const hw = homeworks.find((h) => h.id === c.homework_id)!;
    const score = c.score ?? 3;
    const problems = makeProblems(i * 31 + score + studentId.length, score);
    return {
      id: `sub-${studentId}-${hw.id}`,
      homework_id: hw.id,
      homework_title: hw.title,
      student_id: studentId,
      student_name: s.full_name,
      class_id: s.class_id,
      status: "checked",
      score,
      total_problems: problems.length,
      correct_count: problems.filter((p) => p.status === "correct").length,
      incorrect_count: problems.filter((p) => p.status === "incorrect").length,
      missing_count: 0,
      uncertain_count: problems.filter((p) => p.status === "uncertain").length,
      problems,
      general_feedback:
        score >= 5
          ? "Ajoyib ish! Barcha misollar toʻgʻri va yechimlar tartibli yozilgan."
          : score === 4
            ? "Yaxshi natija. Kasrlarni qoʻshishda maxrajga eʼtibor bering."
            : "Asosiy xato — kasrlarni qoʻshishda maxrajlar ham qoʻshib yuborilgan. Umumiy maxraj mavzusini takrorlang.",
      submitted_at: hw.deadline ?? hw.created_at,
      late: c.late,
      image_seed: i + 3,
    };
  });
}

/** "Tekshirish kerak" navbati: 7 ta noaniq javob */
export const reviewQueue: UncertainReviewItem[] = [
  { id: "rv-1", submission_id: "sub-x1", problem_index: 3, student_name: "Alisher Tursunov", class_name: "8-B", homework_title: "Tenglamalar: uy vazifasi", problem_number: "4", ai_read: "x = 5 yoki x = 3?", expected_answer: "x = 5", ai_suggestion: "correct", confidence: 0.54, crop_seed: 11 },
  { id: "rv-2", submission_id: "sub-x2", problem_index: 2, student_name: "Sevara Rahimova", class_name: "8-B", homework_title: "Kasrlarni qoʻshish va ayirish", problem_number: "3", ai_read: "13/15", expected_answer: "13/15", ai_suggestion: "correct", confidence: 0.61, crop_seed: 12 },
  { id: "rv-3", submission_id: "sub-x3", problem_index: 1, student_name: "Bobur Saidov", class_name: "8-B", homework_title: "Foizlar: test", problem_number: "2", ai_read: "2O (20?)", expected_answer: "20", ai_suggestion: "correct", confidence: 0.48, crop_seed: 13 },
  { id: "rv-4", submission_id: "sub-x4", problem_index: 4, student_name: "Malika Qodirova", class_name: "7-A", homework_title: "Kasrlarni qoʻshish va ayirish", problem_number: "5", ai_read: "1/7", expected_answer: "1/2", ai_suggestion: "incorrect", confidence: 0.57, crop_seed: 14 },
  { id: "rv-5", submission_id: "sub-x5", problem_index: 0, student_name: "Javohir Ergashev", class_name: "9-V", homework_title: "Darajalar: nazorat ishi", problem_number: "1", ai_read: "2⁹ (2⁸?)", expected_answer: "2⁹", ai_suggestion: "correct", confidence: 0.5, crop_seed: 15 },
  { id: "rv-6", submission_id: "sub-x6", problem_index: 2, student_name: "Nilufar Hasanova", class_name: "8-B", homework_title: "Kasrlarni qoʻshish va ayirish", problem_number: "3", ai_read: "3/8", expected_answer: "13/15", ai_suggestion: "incorrect", confidence: 0.63, crop_seed: 16 },
  { id: "rv-7", submission_id: "sub-x7", problem_index: 3, student_name: "Temur Aliyev", class_name: "7-A", homework_title: "Proporsiya: uy vazifasi", problem_number: "4", ai_read: "x = 12", expected_answer: "x = 12", ai_suggestion: "correct", confidence: 0.66, crop_seed: 17 },
];

export const reviewWork: Record<string, string> = {
  "rv-1": "x + 7 = 12 → x = 5",
  "rv-2": "2/3 + 1/5 = 13/15",
  "rv-3": "25% · 80 = 2O",
  "rv-4": "5/6 − 1/3 = 1/7",
  "rv-5": "2⁴ · 2⁵ = 2⁹",
  "rv-6": "2/3 + 1/5 = 3/8",
  "rv-7": "x : 18 = 2 : 3 → x = 12",
};

export const jobs: BackgroundJob[] = [
  { id: "job-8b", title: "8-B nazorat ishi", class_name: "8-B", kind: "control", done: 18, total: 27, eta_minutes: 40, stage: 2, started_at: iso(-50 * 60_000) },
];

export const activity: ActivityItem[] = [
  { id: "a1", text: "Alisher 7-misolni yubordi", at: iso(-4 * 60_000), kind: "submit" },
  { id: "a2", text: "8-A testi tekshirildi", at: iso(-25 * 60_000), kind: "checked" },
  { id: "a3", text: "Madina Yusupova vazifani muddatdan oldin topshirdi", at: iso(-58 * 60_000), kind: "submit" },
  { id: "a4", text: "9-V sinfiga 2 ta yangi oʻquvchi qoʻshildi", at: iso(-3 * 3_600_000), kind: "join" },
  { id: "a5", text: "7-A: 3 ta noaniq javob tasdiqlandi", at: iso(-5 * 3_600_000), kind: "review" },
  { id: "a6", text: "Sevara 5 ta misolni qayta yubordi", at: iso(-20 * 3_600_000), kind: "submit" },
];

export const notifications: AppNotification[] = [
  { id: "n1", role: "teacher", kind: "checked", title: "8-B nazorat ishi tekshirildi", body: "27 ta ishdan 24 tasi baholandi, 3 tasi tasdiqlashingizni kutyapti.", at: iso(-12 * 60_000), read: false, href: "/teacher/checking/job-8b" },
  { id: "n2", role: "teacher", kind: "review", title: "7 ta javob tasdiqlashingizni kutyapti", body: "AI ishonchsiz qolgan javoblarni bir necha soniyada koʻrib chiqing.", at: iso(-40 * 60_000), read: false, href: "/teacher/pending" },
  { id: "n3", role: "teacher", kind: "submitted", title: "Alisher vazifani topshirdi", body: "8-B · Kasrlarni qoʻshish va ayirish", at: iso(-65 * 60_000), read: false, href: "/teacher/classes/c-8b" },
  { id: "n4", role: "teacher", kind: "limit", title: "Tarif limitining 60% ishlatildi", body: "300 tadan 187 ta tekshiruv. Pro tarifida 1 000 ta.", at: iso(-3 * 3_600_000), read: true, href: "/teacher/profile" },
  { id: "n5", role: "teacher", kind: "submitted", title: "Madina vazifani muddatdan oldin topshirdi", body: "8-B · Kasrlarni qoʻshish va ayirish", at: iso(-5 * 3_600_000), read: true, href: "/teacher/students/s-madina" },
  { id: "n6", role: "teacher", kind: "checked", title: "7-A uy vazifasi tekshirildi", body: "Oʻrtacha baho 4,2. 2 ta oʻquvchi topshirmadi.", at: iso(-DAY), read: true, href: "/teacher/classes/c-7a" },
  { id: "n7", role: "teacher", kind: "submitted", title: "9-V: 18 ta ish keldi", body: "Darajalar: uy vazifasi", at: iso(-1.4 * DAY), read: true, href: "/teacher/classes/c-9v" },
  { id: "n8", role: "teacher", kind: "review", title: "Jasur Nazarov uchun tavsiya", body: "Ketma-ket 3 ta past baho. Individual vazifa berishni tavsiya qilamiz.", at: iso(-2 * DAY), read: true, href: "/teacher/students/s-8b-10" },
  { id: "n9", role: "student", kind: "new_task", title: "Yangi vazifa: Kasrlar", body: "Muddat ertaga, 20:00 gacha", at: iso(-20 * 60_000), read: false, href: "/student/tasks/hw-c-8b-up0" },
  { id: "n10", role: "student", kind: "result", title: "Natijangiz tayyor: 5", body: "Foizlar: test — barcha javoblar toʻgʻri!", at: iso(-2 * 3_600_000), read: false, href: "/student/results/latest" },
  { id: "n11", role: "student", kind: "streak", title: "Streakʼingiz xavf ostida!", body: "Bugun 5 daqiqa mashq qilsangiz, 12 kunlik olov oʻchmaydi.", at: iso(-4 * 3_600_000), read: false, href: "/student/practice" },
  { id: "n12", role: "student", kind: "badge", title: "Yangi nishon!", body: "“Erta qush” — vazifani muddatdan oldin topshirdingiz.", at: iso(-DAY), read: true, href: "/student/profile" },
  { id: "n13", role: "student", kind: "result", title: "Natijangiz tayyor: 4", body: "Tenglamalar: uy vazifasi", at: iso(-3 * DAY), read: true, href: "/student/tasks" },
  { id: "n14", role: "student", kind: "new_task", title: "Yangi vazifa: Foizlar", body: "Muddat 3 kundan keyin", at: iso(-4 * DAY), read: true, href: "/student/tasks" },
  { id: "n15", role: "parent", kind: "report", title: "Haftalik hisobot tayyor", body: "Madina bu hafta 6 tadan 5 ta vazifani topshirdi.", at: iso(-2 * 3_600_000), read: false, href: "/parent" },
  { id: "n16", role: "parent", kind: "overdue", title: "Vazifa muddati oʻtdi", body: "Geometriya: uy vazifasi topshirilmadi.", at: iso(-DAY), read: false, href: "/parent" },
  { id: "n17", role: "parent", kind: "report", title: "Ustozdan xabar", body: "Dilnoza Karimova: Madina kasrlar boʻyicha yaxshi oʻsish koʻrsatdi.", at: iso(-3 * DAY), read: true, href: "/parent" },
];

export const payments: PaymentRecord[] = [
  { id: "pay-3", date: iso(-8 * DAY), plan: "Standart · oylik", amount: 69000, method: "Click" },
  { id: "pay-2", date: iso(-38 * DAY), plan: "Standart · oylik", amount: 69000, method: "Payme" },
  { id: "pay-1", date: iso(-68 * DAY), plan: "Standart · sinov", amount: 0, method: "Click" },
];

export const madinaId = madina.id;
