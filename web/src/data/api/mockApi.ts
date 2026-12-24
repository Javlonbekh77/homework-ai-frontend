import type { Api } from "./Api";
import { aiCheck, isAiJob, type AiJob } from "./aiCheck";
import type {
  AnswerProblem,
  AppNotification,
  BackgroundJob,
  ClassDetail,
  EvaluatedProblem,
  Homework,
  JobResultRow,
  Question,
  SchoolClass,
  StudentHome,
  StudentTask,
  Submission,
  TeacherDashboard,
  TopicId,
  TutorSession,
  OmrTest,
  Paper,
  Student,
} from "../types";
import { classes, className, DAY, iso, madina, NOW, rng, studentById, students, teacher, parentUser } from "../mock/people";
import { skills, topicName, topics, TOPIC_IDS } from "../mock/topics";
import { buildQuestion, questions, templateCount } from "../mock/questions";
import { activity, gradebook, homeworks, jobs, makeProblems, notifications, payments, reviewQueue, submissionsFor } from "../mock/records";
import { badges, leaderboard, LEVELS, parentData, practiceBank, tutorReplies, tutorSessions, weekActivity } from "../mock/student";

/** Kechikish koeffitsienti: VITE_MOCK_LATENCY=0 — darhol, 1 — odatiy (standart), 2 — sekin tarmoq */
const LATENCY = Number(import.meta.env.VITE_MOCK_LATENCY ?? 1) || 0;

/** 300–800 ms kechikish: yuklanish (skeleton) holatlari koʻrinsin */
function delay<T>(value: T, min = 300, max = 800): Promise<T> {
  const ms = (min + Math.random() * (max - min)) * LATENCY;
  return new Promise((res) => setTimeout(() => res(structuredClone(value)), ms));
}

// Test blanklari sahifa yangilansa ham yo'qolmasin (QR'dagi test ID chop etilgan blanklarda qoladi)
const OMR_KEY = "smartcheck.mock.omrTests";
function loadOmrTests(): OmrTest[] | null {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(OMR_KEY);
    return raw ? (JSON.parse(raw) as OmrTest[]) : null;
  } catch {
    return null;
  }
}
function persistOmrTests() {
  try {
    localStorage.setItem(OMR_KEY, JSON.stringify(state.omrTests));
  } catch {
    /* xotira to'la yoki yopiq: mock uchun muhim emas */
  }
}

const PAPER_KEY = "smartcheck.mock.papers";
const papers = {
  all: (): Record<string, Paper> => {
    try {
      return JSON.parse(localStorage.getItem(PAPER_KEY) ?? "{}") as Record<string, Paper>;
    } catch {
      return {};
    }
  },
  put: (v: Record<string, Paper>) => localStorage.setItem(PAPER_KEY, JSON.stringify(v)),
};

// ----- ichki holat (sessiya davomida) -----
const state = {
  classes: [...classes],
  reviewQueue: [...reviewQueue],
  notifications: [...notifications],
  jobs: [...jobs],
  questions: [...questions],
  sessions: structuredClone(tutorSessions) as TutorSession[],
  submittedTasks: new Set<string>(),
  scoreOverrides: new Map<string, number>(),
  newSubmissions: new Map<string, Submission>(),
  homeworks: [...homeworks],
  merged: [] as { class_id: string; student: Student; into: string; cells: { homework_id: string; score: number | null; late: boolean }[] }[],
  omrTests: loadOmrTests() ?? [
    {
      id: "K7P2QX",
      title: "Algebra: kasrlar",
      class_id: "c-8b",
      class_name: "8-B",
      subject: "Matematika",
      questions: 20,
      options: 4,
      variants: 2,
      keys: ["ACDBBCACABDBCADBACDA", "BDACCADBDCABDCBADBCA"],
      id_mode: "named",
      paper: "A4",
      per_sheet: 2,
      shared_copies: 27,
      created_at: iso(-2 * DAY),
      updated_at: iso(-2 * DAY),
    },
  ] as OmrTest[],
};

/** QR-kodga sig'adigan qisqa test ID (6 belgi, chalkash 0/O, 1/I yo'q) */
function omrId(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return state.omrTests.some((t) => t.id === s) ? omrId() : s;
}

const jobStart = new Map<string, number>();

function jobProgress(job: BackgroundJob): BackgroundJob {
  const started = jobStart.get(job.id);
  if (!started) return job;
  const elapsed = (Date.now() - started) / 1000;
  const total = job.fast ? 6 : 12; // mock: 10–15 soniyada tayyor
  const p = Math.min(1, elapsed / total);
  const stage = (p >= 1 ? 3 : p > 0.6 ? 2 : p > 0.2 ? 1 : 0) as BackgroundJob["stage"];
  return { ...job, done: Math.round(job.total * p), stage, eta_minutes: p >= 1 ? 0 : Math.max(1, Math.round((1 - p) * (job.fast ? 5 : 90))) };
}

/** Lokal AI topshirigʻi -> ekrandagi BackgroundJob */
export function fromAiJob(j: AiJob): BackgroundJob {
  return { id: j.id, title: j.title, class_name: j.class_name, kind: j.kind, done: j.done, total: j.total, stage: j.stage, eta_minutes: j.eta_minutes, started_at: j.started_at, error: j.error };
}

function teacherDashboard(): TeacherDashboard {
  const pick = (id: string) => studentById(id)!;
  const attention = [
    { student: pick("s-8b-4"), reason: "3 vazifani topshirmadi", tone: "ember" as const },
    { student: pick("s-8b-7"), reason: "Kasrlar boʻyicha pasayish", tone: "gold" as const },
    { student: pick("s-8b-10"), reason: "Ketma-ket 3 ta 2 baho", tone: "ember" as const },
    { ...(() => { const s = students.find((x) => x.class_id === "c-7a" && x.status === "declining")!; return { student: s, reason: "Tenglamalarda qiynalyapti", tone: "gold" as const }; })() },
    { ...(() => { const s = students.find((x) => x.class_id === "c-9v" && x.status === "inactive")!; return { student: s, reason: "5 kundan beri faol emas", tone: "info" as const }; })() },
  ];
  const mastery = TOPIC_IDS.map((tp) => ({
    topic_id: tp,
    topic: topicName(tp),
    mastery: Math.round(students.reduce((a, s) => a + s.mastery[tp], 0) / students.length),
  })).sort((a, b) => a.mastery - b.mastery);
  const deadlines = state.homeworks
    .filter((h) => h.deadline && new Date(h.deadline).getTime() > NOW && new Date(h.deadline).getTime() < NOW + 7 * DAY)
    .sort((a, b) => (a.deadline! < b.deadline! ? -1 : 1));
  return {
    teacher,
    summary_line: `2 ta sinf vazifani topshirdi, ${state.reviewQueue.length} ta javob sizni kutyapti`,
    saved_minutes_week: 340,
    saved_minutes_prev_week: 255,
    kpis: {
      checked: { value: 142, trend: [88, 96, 104, 99, 118, 126, 142] },
      avg_score: { value: 4.1, trend: [3.9, 4.0, 3.9, 4.1, 4.0, 4.2, 4.1] },
      submission_rate: { value: 0.89, trend: [0.81, 0.84, 0.83, 0.86, 0.88, 0.87, 0.89] },
      to_review: { value: state.reviewQueue.length, trend: [12, 9, 11, 6, 8, 5, state.reviewQueue.length] },
    },
    jobs: state.jobs.map(jobProgress),
    attention,
    hardest_topics: mastery.slice(0, 5),
    deadlines,
    activity,
  };
}

function classDetail(id: string): ClassDetail {
  const cls = state.classes.find((c) => c.id === id) ?? state.classes[0];
  const list = students.filter((s) => s.class_id === cls.id);
  const hws = state.homeworks.filter((h) => h.class_id === cls.id);
  const lastTitle = hws.filter((h) => h.workflow_status === "checked").at(-1)?.title ?? null;
  return {
    cls,
    students: list.map((s) => ({ ...s, last_submission_title: s.status === "inactive" ? null : lastTitle })),
    homeworks: [...hws].reverse(),
    gradebook: gradebook.filter((g) => list.some((s) => s.id === g.student_id)),
    merged: state.merged.filter((m) => m.class_id === cls.id).map(({ student, into }) => ({ id: student.id, name: student.full_name, into })),
    heatmap: list.flatMap((s) => TOPIC_IDS.map((tp) => ({ student_id: s.id, topic_id: tp, value: s.mastery[tp] }))),
  };
}

function pickQuestions(topic: TopicId, difficulty: number, count: number, exclude: string[] = []) {
  const r = rng(Date.now() % 100000);
  const out: Question[] = [];
  let i = 0;
  while (out.length < count && i < 50) {
    const idx = Math.floor(r() * templateCount(topic));
    const q = buildQuestion(topic, idx, Math.floor(r() * 1e6));
    q.status = "approved";
    if (!exclude.includes(q.id) && (Math.abs(q.difficulty - difficulty) <= 1 || i > 20)) out.push(q);
    i++;
  }
  return out;
}

function studentTasks(): StudentTask[] {
  const mine = state.homeworks.filter((h) => h.class_id === madina.class_id);
  const subs = submissionsFor(madina.id);
  return mine
    .map((h): StudentTask => {
      const sub = subs.find((s) => s.homework_id === h.id);
      const dl = h.deadline ? new Date(h.deadline).getTime() : 0;
      const fresh = state.newSubmissions.get(`sub-new-${h.id}`);
      if (fresh) return { homework: h, state: "graded", submission: fresh };
      if (state.submittedTasks.has(h.id)) return { homework: h, state: "checking" };
      if (sub) return { homework: h, state: "graded", submission: sub };
      if (h.workflow_status === "checked") return { homework: h, state: dl < NOW ? "overdue" : "new" };
      return { homework: h, state: dl < NOW ? "overdue" : "new" };
    })
    .reverse();
}

function levelOf(xp: number) {
  const idx = [...LEVELS].reverse().find((l) => xp >= l.xp)!;
  const next = LEVELS.find((l) => l.xp > xp);
  return { level: idx.id, progress: next ? (xp - idx.xp) / (next.xp - idx.xp) : 1, next: next?.xp ?? idx.xp };
}

/** Savoldagi "a/b + c/d" ni doskada qadamma-qadam koʻrsatadi */
function fractionBoard(text: string): string[] | undefined {
  const m = text.match(/(\d+)\s*\/\s*(\d+)\s*([+−-])\s*(\d+)\s*\/\s*(\d+)/);
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  if (!m) return /kasr|qoʻsh/i.test(text) ? ["\\frac{1}{2} + \\frac{1}{3}", "= \\frac{3}{6} + \\frac{2}{6}", "= \\frac{5}{6}"] : undefined;
  const [a, b, op, c, d] = [Number(m[1]), Number(m[2]), m[3] === "+" ? "+" : "-", Number(m[4]), Number(m[5])];
  const l = (b * d) / g(b, d);
  const x = a * (l / b), y = c * (l / d);
  const n = op === "+" ? x + y : x - y;
  const k = g(Math.abs(n), l) || 1;
  const steps = [`\\frac{${a}}{${b}} ${op} \\frac{${c}}{${d}}`, `= \\frac{${x}}{${l}} ${op} \\frac{${y}}{${l}}`, `= \\frac{${n}}{${l}}`];
  if (k > 1) steps.push(`= \\frac{${n / k}}{${l / k}}`);
  return steps;
}

export const mockApi: Api = {
  async signIn(_method, role) {
    return delay({ id: role === "teacher" ? teacher.id : role === "student" ? madina.id : parentUser.id, full_name: role === "teacher" ? teacher.full_name : role === "student" ? madina.full_name : parentUser.full_name, role }, 600, 900);
  },

  getMe: () => delay(teacher, 200, 400),
  getTeacherDashboard: () => delay(teacherDashboard()),
  getClasses: () => delay(state.classes),
  async createClass(input) {
    const code = `${input.name.replace(/[^0-9A-Za-zА-я]/g, "").toUpperCase().slice(0, 3)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const c: SchoolClass = { id: `c-${Date.now()}`, name: input.name, subject: input.subject, teacher_id: teacher.id, join_code: code, student_count: 0, grade: input.grade, avg_score: 0, submission_rate: 0, trend: [] };
    state.classes.push(c);
    return delay(c, 700, 1000);
  },
  getClassDetail: (id) => delay(classDetail(id)),
  getClassAiSummary: (id) =>
    delay(
      id === "c-8b"
        ? "Sinfning 60% kasrlarni qoʻshishda maxrajni unutyapti: suratlarni ham, maxrajlarni ham qoʻshib yuborishmoqda. Tenglamalar va proporsiya boʻyicha natijalar yaxshi (oʻrtacha 78%). Tavsiya: keyingi darsda 10 daqiqa umumiy maxrajni vizual (pitsa/lenta) misollar bilan takrorlang va zaif 9 oʻquvchiga 5 tadan individual misol bering."
        : "Sinf darajalar va koʻphadlar boʻyicha barqaror. Eng past natija — uchburchaklar (Pifagor teoremasi): 41% oʻquvchi gipotenuza va katetni almashtiryapti. Tavsiya: chizma bilan 3 ta misol va qisqa test.",
      900,
      1400,
    ),
  getStudentProfile(id) {
    const s = studentById(id) ?? madina;
    const classmates = students.filter((x) => x.class_id === s.class_id);
    const avg = Object.fromEntries(TOPIC_IDS.map((tp) => [tp, Math.round(classmates.reduce((a, x) => a + x.mastery[tp], 0) / classmates.length)])) as Record<TopicId, number>;
    const weak = [...TOPIC_IDS].sort((a, b) => s.mastery[a] - s.mastery[b]).slice(0, 3);
    const subs = submissionsFor(s.id).map((x) => ({ ...x, score: state.scoreOverrides.get(x.id) ?? x.score }));
    const first = s.full_name.split(" ")[0];
    const summary =
      s.status === "excellent"
        ? `${first} barqaror yuqori natija koʻrsatmoqda: tenglamalar va proporsiya boʻyicha sinfdan ancha yuqori. Zaif joy — ${topicName(weak[0]).toLowerCase()}: murakkab misollarda shoshilib, hisoblashda xato qiladi. Tavsiya: qiyinroq misollar bilan ragʻbatlantirish.`
        : s.status === "declining"
          ? `Soʻnggi 4 haftada ${first}ning baholari pasaymoqda (${s.trend[7]} → ${s.trend[11]}). Asosiy qiyinchilik — ${topicName(weak[0]).toLowerCase()} va ${topicName(weak[1]).toLowerCase()}. Kuchli tomoni — ${topicName([...TOPIC_IDS].sort((a, b) => s.mastery[b] - s.mastery[a])[0]).toLowerCase()}. Tavsiya: zaif mavzu boʻyicha 5 ta oson misoldan boshlab individual vazifa bering.`
          : s.status === "inactive"
            ? `${first} soʻnggi haftalarda ${s.missed_count} ta vazifani topshirmadi. Topshirgan ishlarida natija oʻrtacha. Tavsiya: ota-ona bilan bogʻlanish va qisqa, oson vazifa bilan qaytarish.`
            : `${first}ning natijalari barqaror oʻrtacha darajada. ${topicName(weak[0])} boʻyicha sinf oʻrtachasidan pastroq. Kuchli tomoni — mustaqil ishlash. Tavsiya: zaif mavzu boʻyicha individual vazifa.`;
    return delay({
      student: s,
      class_name: className(s.class_id),
      class_avg_mastery: avg,
      grade_history: s.trend.map((v, i) => ({ week: `${i + 1}-h`, score: v })),
      ai_summary: summary,
      weak_topics: weak,
      submissions: subs,
    });
  },
  getSubmission(id) {
    const sid = id.replace(/^sub-/, "").split("-hw-")[0];
    const sub = submissionsFor(sid).find((x) => x.id === id) ?? submissionsFor(madina.id)[0];
    return delay({ ...sub, score: state.scoreOverrides.get(sub.id) ?? sub.score });
  },
  async updateSubmissionScore(id, score) {
    state.scoreOverrides.set(id, score);
    return mockApi.getSubmission(id);
  },
  draftIndividualTask: (studentId, topicId, difficulty, count) =>
    delay({ student_id: studentId, topic_id: topicId, difficulty, count, questions: pickQuestions(topicId, difficulty, count) }, 900, 1300),
  replaceQuestion: (topicId, difficulty, exclude) => delay(pickQuestions(topicId, difficulty, 1, exclude)[0], 300, 500),
  sendIndividualTask: () => delay({ ok: true as const }, 700, 900),
  getClassStudents: (classId) => delay(students.filter((s) => s.class_id === classId)),
  async addStudents(classId, names) {
    names.forEach((full_name, i) => students.push({
      id: `m_${Date.now()}${i}`, full_name, class_id: classId, avatar_color: "#7A6150", avg_score: 0, streak: 0, last_active: new Date().toISOString(), last_submission_title: null,
      status: "inactive", trend: [], mastery: Object.fromEntries(TOPIC_IDS.map((tp) => [tp, 0])) as Record<TopicId, number>, missed_count: 0, xp: 0, manual: true,
    }));
    const c = state.classes.find((x) => x.id === classId);
    if (c) c.student_count += names.length;
    return delay(undefined, 200, 400);
  },
  async mergeStudents(classId, keep, drop) {
    const i = students.findIndex((s) => s.id === drop);
    if (i < 0) throw new Error("Oʻquvchi topilmadi");
    // qolgan oʻquvchida yoʻq baholar koʻchiriladi
    const cells = gradebook.filter((g) => g.student_id === keep && g.score == null).flatMap((g) => {
      const from = gradebook.find((x) => x.student_id === drop && x.homework_id === g.homework_id && x.score != null);
      if (!from) return [];
      const was = { homework_id: g.homework_id, score: g.score, late: g.late };
      Object.assign(g, { score: from.score, late: from.late, missing: false });
      return [was];
    });
    const [student] = students.splice(i, 1);
    state.merged.push({ class_id: classId, student, into: keep, cells });
    const c = state.classes.find((x) => x.id === classId);
    if (c) c.student_count -= 1;
    return delay(undefined, 200, 400);
  },
  async splitStudent(classId, dropped) {
    const m = state.merged.find((x) => x.student.id === dropped);
    if (!m) return;
    state.merged = state.merged.filter((x) => x !== m);
    students.push(m.student);
    for (const w of m.cells) Object.assign(gradebook.find((g) => g.student_id === m.into && g.homework_id === w.homework_id)!, { score: w.score, late: w.late, missing: true });
    const c = state.classes.find((x) => x.id === classId);
    if (c) c.student_count += 1;
    return delay(undefined, 200, 400);
  },

  async analyzeSource(files, topicId, instruction) {
    // haqiqiy sahifalar: lokal AI oʻqiydi, tenglama/hisoblarni kod yechadi
    if (files.length) return (await aiCheck.analyzeSource(files, instruction)).problems;
    const tp = topicId ?? "fractions";
    const qs = pickQuestions(tp, 2, 6);
    const problems: AnswerProblem[] = qs.map((q, i) => ({
      problem_number: `${142 + i}`,
      problem_text: q.text,
      correct_answer: q.answer,
      solution_steps: ["Shartni yozamiz", "Umumiy qoidani qoʻllaymiz", `Javob: ${q.answer}`],
      unreadable_parts: i === 4 ? ["ikkinchi qator biroz xira"] : [],
      confidence: i === 4 ? 0.71 : 0.9 + (i % 3) * 0.03,
    }));
    return delay(problems, 2200, 2800);
  },
  async publishHomework(input) {
    const names = input.class_ids.map(className);
    const recipients = input.student_ids.length || input.class_ids.reduce((a, id) => a + (state.classes.find((c) => c.id === id)?.student_count ?? 0), 0);
    const hw: Homework = {
      id: `hw-new-${Date.now()}`,
      class_id: input.class_ids[0] ?? null,
      target_class_name: names[0],
      teacher_id: teacher.id,
      teacher_name: teacher.full_name,
      title: input.title,
      description: input.description,
      subject: input.subject,
      kind: input.kind,
      topic_id: input.topic_id,
      status: "published",
      workflow_status: "published",
      approved_answer_key: { problems: input.problems },
      answer_key_approved: true,
      max_score: 5,
      deadline: input.deadline,
      allow_resubmission: true,
      created_at: new Date().toISOString(),
      published_at: new Date().toISOString(),
      assigned_count: recipients,
      submitted_count: 0,
      avg_score: null,
    };
    state.homeworks.push(hw);
    return delay({ homework: hw, recipients, class_names: names }, 900, 1200);
  },
  async startCheckJob(input) {
    const real = Object.entries(input.files ?? {}).filter(([, f]) => f.length);
    if (real.length) {
      // haqiqiy rasmlar: lokal AI serverida fon topshirigʻi
      const cls = state.classes.find((c) => c.id === input.class_id);
      const job = fromAiJob(
        await aiCheck.createJob({
          kind: input.kind,
          title: input.title,
          class_name: cls?.name ?? className(input.class_id),
          students: real.map(([id, files]) => ({ id, name: studentById(id)?.full_name ?? id, files, key: input.keys_by_student?.[id] })),
          answer_key: input.answer_key,
          question_count: input.question_count,
        }),
      );
      state.jobs.unshift(job);
      return job;
    }
    const total = Object.keys(input.files_by_student).length || (state.classes.find((c) => c.id === input.class_id)?.student_count ?? 20);
    const job: BackgroundJob = { id: `job-${Date.now()}`, title: input.title, class_name: className(input.class_id), kind: input.kind, done: 0, total, eta_minutes: 90, stage: 0, started_at: new Date().toISOString() };
    state.jobs.unshift(job);
    jobStart.set(job.id, Date.now());
    return delay(job, 600, 900);
  },
  async getJob(id) {
    if (isAiJob(id)) {
      const j = fromAiJob(await aiCheck.getJob(id));
      const i = state.jobs.findIndex((x) => x.id === id);
      if (i >= 0) state.jobs[i] = j;
      if (j.stage === 3 && !j.error && !state.notifications.some((n) => n.id === `n-${id}`)) {
        state.notifications.unshift({ id: `n-${id}`, role: "teacher", kind: "checked", title: `${j.class_name} ${j.kind === "test" ? "testi" : "nazorat ishi"} tekshirildi`, body: `${j.total} ta ish lokal AI bilan baholandi.`, at: new Date().toISOString(), read: false, href: `/teacher/checking/${id}` });
      }
      return j;
    }
    let job = state.jobs.find((j) => j.id === id);
    if (!job) {
      job = { id, title: "Nazorat ishi", class_name: "8-B", kind: "control", done: 0, total: 27, eta_minutes: 60, stage: 0, started_at: new Date().toISOString() };
      state.jobs.unshift(job);
    }
    if (!jobStart.has(id)) jobStart.set(id, Date.now() - 4000);
    const p = jobProgress(job);
    if (p.stage === 3 && !state.notifications.some((n) => n.id === `n-${id}`)) {
      state.notifications.unshift({ id: `n-${id}`, role: "teacher", kind: "checked", title: `${job.class_name} ${job.title.toLowerCase().includes("test") ? "testi" : "nazorat ishi"} tekshirildi`, body: `${job.total} ta ish baholandi. 3 tasi tasdiqlashingizni kutyapti.`, at: new Date().toISOString(), read: false, href: `/teacher/checking/${id}` });
    }
    return delay(p, 150, 300);
  },
  getJobs: () => delay(state.jobs.map((j) => (isAiJob(j.id) ? j : jobProgress(j)))),
  async fastCheck(id) {
    if (isAiJob(id)) return mockApi.getJob(id); // lokal AI: navbat bitta, tezlashtirib boʻlmaydi
    const job = state.jobs.find((j) => j.id === id);
    if (job) {
      job.fast = true;
      jobStart.set(id, Date.now() - 2000);
    }
    return mockApi.getJob(id);
  },
  async getJobResults(id) {
    if (isAiJob(id)) {
      const j = await aiCheck.getJob(id);
      return (j.results ?? []).map((r): JobResultRow => ({ student_id: r.student_id, student_name: r.student_name, score: r.score, correct: r.correct, total: r.total, uncertain: r.uncertain, detail: r.detail, pages: r.pages, error: r.error }));
    }
    const job = state.jobs.find((j) => j.id === id);
    const cls = state.classes.find((c) => c.name === job?.class_name) ?? state.classes[1];
    const r = rng(id.length * 7 + 3);
    return delay(
      students
        .filter((s) => s.class_id === cls.id)
        .map((s) => {
          const total = 10;
          const correct = Math.max(2, Math.min(10, Math.round(s.avg_score * 2 + (r() - 0.5) * 3)));
          return { student_id: s.id, student_name: s.full_name, score: Math.max(2, Math.min(5, Math.round(correct / 2))), correct, total, uncertain: r() < 0.12 ? 1 : 0 };
        })
        .sort((a, b) => a.student_name.localeCompare(b.student_name))
        .slice(0, job?.total ?? 30),
    );
  },

  getReviewQueue: () => delay(state.reviewQueue),
  async reviewItem(id) {
    state.reviewQueue = state.reviewQueue.filter((r) => r.id !== id);
    return delay({ remaining: state.reviewQueue.length }, 120, 250);
  },
  async undoReview(item) {
    if (!state.reviewQueue.some((r) => r.id === item.id)) state.reviewQueue.unshift(item);
    await delay(null, 100, 200);
  },

  getTopics: (grade) => delay(topics.filter((tp) => !grade || tp.grade === grade || true)),
  getSkills: (topicId) => delay(skills.filter((s) => s.topic_id === topicId), 150, 300),
  getQuestions(f) {
    const q = f.q?.toLowerCase().trim();
    return delay(
      state.questions.filter(
        (x) =>
          (!f.topic_id || x.topic_id === f.topic_id) &&
          (!f.skill_id || x.skill_id === f.skill_id) &&
          (!f.status || x.status === f.status) &&
          (!f.difficulty || x.difficulty === f.difficulty) &&
          (!q || x.text.toLowerCase().includes(q) || topicName(x.topic_id).toLowerCase().includes(q)),
      ),
    );
  },
  generateVariant(id) {
    const original = state.questions.find((q) => q.id === id)!;
    const idx = Number(original.id.split("-")[2]);
    let variant = buildQuestion(original.topic_id, idx, Math.floor(Math.random() * 1e6));
    for (let i = 0; i < 5 && variant.text === original.text; i++) variant = buildQuestion(original.topic_id, idx, Math.floor(Math.random() * 1e6));
    variant = { ...variant, status: "draft", used_count: 0 };
    const changed = Object.entries(variant.parameters ?? {})
      .filter(([k, v]) => original.parameters?.[k] !== v)
      .map(([, v]) => String(v));
    return delay({ original, variant, changed }, 900, 1300);
  },
  generateQuestions: (topicId, count, difficulty) =>
    delay(pickQuestions(topicId, difficulty, count).map((q) => ({ ...q, status: "draft" as const, used_count: 0, id: `${q.id}-ai` })), 2000, 2600),
  async saveQuestions(qs) {
    state.questions.unshift(...qs.map((q) => ({ ...q, status: "approved" as const })));
    return delay({ ok: true as const }, 400, 600);
  },
  async updateQuestionStatus(id, status) {
    const q = state.questions.find((x) => x.id === id)!;
    q.status = status;
    return delay(q, 200, 300);
  },

  getPayments: () => delay(payments),
  pay: () => delay({ ok: true as const }, 1500, 1500),
  search(q) {
    const s = q.toLowerCase().trim();
    if (!s) return delay([], 80, 120);
    const items = [
      ...students.filter((x) => x.full_name.toLowerCase().includes(s)).slice(0, 6).map((x) => ({ id: x.id, kind: "student" as const, title: x.full_name, subtitle: `${className(x.class_id)} · oʻrtacha ${x.avg_score.toFixed(1).replace(".", ",")}`, href: `/teacher/students/${x.id}` })),
      ...state.classes.filter((c) => c.name.toLowerCase().includes(s)).map((c) => ({ id: c.id, kind: "class" as const, title: `${c.name} sinf`, subtitle: `${c.student_count} oʻquvchi`, href: `/teacher/classes/${c.id}` })),
      ...state.homeworks.filter((h) => h.title.toLowerCase().includes(s)).slice(0, 5).map((h) => ({ id: h.id, kind: "homework" as const, title: h.title, subtitle: h.target_class_name ?? "", href: `/teacher/classes/${h.class_id}` })),
    ];
    return delay(items, 120, 220);
  },

  getStudentHome() {
    const tasks = studentTasks();
    const lv = levelOf(madina.xp);
    const home: StudentHome = {
      me: { ...madina, level: lv.level as 1 | 2 | 3 | 4 | 5, level_progress: lv.progress, next_level_xp: lv.next, plan: "plus", freeze_available: true },
      main_task: tasks.filter((t) => t.state === "new").sort((a, b) => (a.homework.deadline ?? "").localeCompare(b.homework.deadline ?? ""))[0] ?? null,
      recent_results: submissionsFor(madina.id).slice(0, 3),
      mistakes_topic: "Kasrlar",
      mistakes_count: 4,
      badges,
      week_activity: weekActivity,
      today_minutes: 11,
      growth_percent: 15,
    };
    return delay(home);
  },
  getStudentTasks: () => delay(studentTasks()),
  getStudentTask(id) {
    const t = studentTasks().find((x) => x.homework.id === id) ?? studentTasks()[0];
    return delay(t);
  },
  async submitTask(id, payload) {
    const hw = state.homeworks.find((h) => h.id === id)!;
    let problems: EvaluatedProblem[];
    let feedback = "Yaxshi ish! Bitta misolda maxrajlar qoʻshib yuborilgan — umumiy maxrajni eslang.";
    let realScore: number | null = null;
    if (payload.files?.length) {
      // haqiqiy daftar suratlari: lokal AI oʻqiydi, yakuniy javoblar tasdiqlangan kalit bilan solishtiriladi
      const key = (hw?.approved_answer_key?.problems ?? []).map((p) => ({ problem_number: p.problem_number, correct_answer: p.correct_answer.replace(/\$/g, "") }));
      const byNum = new Map<string, EvaluatedProblem>();
      const rank: Record<string, number> = { correct: 3, incorrect: 2, uncertain: 1, missing: 0 };
      for (const f of payload.files) {
        const r = await aiCheck.written(f, key);
        for (const p of r.problems) {
          const cur = byNum.get(p.problem_number);
          if (!cur || rank[p.status] > rank[cur.status]) byNum.set(p.problem_number, p);
        }
      }
      problems = [...byNum.values()];
      const correct = problems.filter((p) => p.status === "correct").length;
      const pct = problems.length ? (correct * 100) / problems.length : 0;
      realScore = pct >= 86 ? 5 : pct >= 71 ? 4 : pct >= 56 ? 3 : 2;
      const wrong = problems.filter((p) => p.status === "incorrect").map((p) => p.problem_number);
      const unsure = problems.filter((p) => p.status === "uncertain").length;
      feedback =
        !problems.length ? "Daftardan masala topilmadi — rasmni yorugʻroq joyda, toʻliq qilib qayta oling."
        : correct === problems.length ? "Hammasi toʻgʻri, barakalla!"
        : `${problems.length} ta masaladan ${correct} tasi toʻgʻri.${wrong.length ? ` Xato: ${wrong.join(", ")}.` : ""}${unsure ? ` ${unsure} tasini oʻqituvchi koʻradi.` : ""}`;
    } else {
      problems = makeProblems(7, 4);
    }
    state.submittedTasks.add(id);
    const sub: Submission = {
      id: `sub-new-${id}`,
      homework_id: id,
      homework_title: hw?.title ?? "Vazifa",
      student_id: madina.id,
      student_name: madina.full_name,
      class_id: madina.class_id,
      status: problems.some((p) => p.status === "uncertain") ? "needs_review" : "checked",
      score: realScore ?? (payload.answers ? 5 : 4),
      total_problems: problems.length,
      correct_count: problems.filter((p) => p.status === "correct").length,
      incorrect_count: problems.filter((p) => p.status === "incorrect").length,
      missing_count: problems.filter((p) => p.status === "missing").length,
      uncertain_count: problems.filter((p) => p.status === "uncertain").length,
      problems,
      general_feedback: feedback,
      submitted_at: new Date().toISOString(),
      late: false,
      image_seed: 5,
    };
    state.newSubmissions.set(sub.id, sub);
    return delay(sub, 900, 1200);
  },
  getResult(id) {
    const fresh = state.newSubmissions.get(id);
    if (fresh) return delay(fresh, 300, 500);
    const subs = submissionsFor(madina.id);
    const s = subs.find((x) => x.id === id) ?? subs.find((x) => x.score === 4) ?? subs[0];
    return delay(s);
  },
  getPractice: (mode) => delay(practiceBank[mode]),
  getBadges: () => delay(badges),
  getLeaderboard: () => delay(leaderboard),
  getTutorSessions: () => delay(state.sessions),
  async sendTutorMessage(sessionId, text) {
    let s = state.sessions.find((x) => x.id === sessionId);
    if (!s) {
      s = { id: `ts-${Date.now()}`, title: text.slice(0, 40), topic: "Matematika", updated_at: new Date().toISOString(), messages: [] };
      state.sessions.unshift(s);
    }
    s.messages.push({ id: `u-${Date.now()}`, sender: "user", text });
    const reply = { id: `a-${Date.now()}`, sender: "ai" as const, text: tutorReplies[(s.messages.length / 2) % tutorReplies.length | 0], board: fractionBoard(text) };
    s.messages.push(reply);
    s.updated_at = new Date().toISOString();
    return delay({ session_id: s.id, reply }, 900, 1500);
  },

  getParentCode: () => delay("K7MX-42PQ", 150, 300),
  lookupClass: (code) => delay({ class_id: "c-8b", class_name: "8-B", teacher_name: code ? teacher.full_name : "" }, 600, 900),
  joinClass: () => delay({ class_id: "c-8b", class_name: "8-B", teacher_name: teacher.full_name }, 600, 900),

  getParentChildren() {
    const madinaSubs = studentTasks();
    const second = students.find((s) => s.class_id === "c-7a" && s.status === "steady")!;
    return delay([
      {
        student: madina,
        class_name: "8-B",
        weekly: { submitted: 5, assigned: 6, avg: 4.5, note: "Kasrlar mavzusida yaxshi oʻsish bor." },
        grade_history: madina.trend.map((v, i) => ({ week: `${i + 1}-h`, score: v })),
        strong_topics: ["Tenglamalar", "Proporsiya", "Funksiyalar"],
        weak_topics: ["Kasrlar", "Koʻphadlar"],
        upcoming: madinaSubs.filter((t) => t.state === "new").map((t) => t.homework),
        teacher_messages: parentData.teacherMessages,
        plan: "plus",
      },
      {
        student: { ...second, full_name: "Bekzod Yusupov", id: "s-bekzod" },
        class_name: "7-A",
        weekly: { submitted: 4, assigned: 5, avg: 4.0, note: "Tenglamalarda biroz qiynalmoqda, lekin barqaror." },
        grade_history: second.trend.map((v, i) => ({ week: `${i + 1}-h`, score: v })),
        strong_topics: ["Foizlar", "Uchburchaklar"],
        weak_topics: ["Tenglamalar"],
        upcoming: state.homeworks.filter((h) => h.class_id === "c-7a" && h.workflow_status === "published"),
        teacher_messages: [],
        plan: "free",
      },
    ]);
  },
  linkChild: () => delay({ ok: true as const }, 800, 1000),

  getNotifications: (role) => delay(state.notifications.filter((n) => n.role === role), 200, 400),
  async markNotificationRead(id) {
    const n = state.notifications.find((x) => x.id === id);
    if (n) n.read = true;
    await delay(null, 50, 100);
  },
  async markAllNotificationsRead(role) {
    state.notifications.forEach((n: AppNotification) => {
      if (n.role === role) n.read = true;
    });
    await delay(null, 100, 200);
  },
  // ----- test blanklari -----
  getOmrTests: () => delay([...state.omrTests].sort((a, b) => b.updated_at.localeCompare(a.updated_at))),
  async getOmrTest(id) {
    const t = state.omrTests.find((x) => x.id === id);
    if (!t) throw new Error("Test topilmadi");
    return delay(t);
  },
  async saveOmrTest(input) {
    const cls = state.classes.find((c) => c.id === input.class_id);
    const now = new Date().toISOString();
    const prev = input.id ? state.omrTests.find((x) => x.id === input.id) : undefined;
    const t: OmrTest = { ...input, id: prev?.id ?? omrId(), class_name: cls?.name ?? "", created_at: prev?.created_at ?? now, updated_at: now };
    state.omrTests = prev ? state.omrTests.map((x) => (x.id === t.id ? t : x)) : [t, ...state.omrTests];
    persistOmrTests();
    return delay(t, 200, 400);
  },
  async deleteOmrTest(id) {
    state.omrTests = state.omrTests.filter((x) => x.id !== id);
    persistOmrTests();
    return delay(undefined, 100, 200);
  },

  async getPaper(id) {
    const p = papers.all()[id];
    if (!p) throw new Error("Test topilmadi");
    return delay(p, 50, 150);
  },
  async savePaper(p) {
    papers.put({ ...papers.all(), [p.id]: p });
    return delay(p, 100, 200);
  },
  async deletePaper(id) {
    const { [id]: _drop, ...rest } = papers.all();
    papers.put(rest);
  },
};

export const mockNow = { iso, DAY };
