/**
 * Haqiqiy baza: Firestore (matnlar) + R2 (rasmlar).
 *
 * Bu bosqichda ulangan: kirish, sinflar, sinfga qo'shilish, vazifa berish, topshirish (rasm bilan),
 * natija, o'qituvchi bahosi, bildirishnomalar, ota-onani bog'lash.
 * Qolgan metodlar (savollar bazasi, OMR, tutor, to'lov, ota-ona sahifasi) hozircha mock'dan.
 *
 * ID'lar: vazifa va topshiriq yo'li sinfga bog'liq, shuning uchun ID = "{classId}~{docId}".
 */
import type { Api } from "@/data/api/Api";
import { mockApi } from "@/data/api/mockApi";
import { TOPIC_IDS } from "@/data/mock/topics";
import type {
  AppNotification, ClassDetail, EvaluatedProblem, GradebookCell, Homework, SchoolClass, Student, StudentProfileData,
  StudentTask, Submission, Teacher, TopicId,
} from "@/data/types";
import { sdk, type Sdk } from "./sdk";
import { cloud, currentUser } from "./session";
import { pageUrls, uploadImage } from "./images";

type Doc = Record<string, unknown>;

const SEP = "~";
const join = (cid: string, id: string) => `${cid}${SEP}${id}`;
function split(id: string): [string, string] {
  const i = id.indexOf(SEP);
  if (i < 0) throw new Error("Noto'g'ri havola");
  return [id.slice(0, i), id.slice(i + 1)];
}

/** Firestore Timestamp | ISO satr → ISO satr */
function iso(v: unknown): string {
  if (!v) return new Date(0).toISOString();
  if (typeof v === "string") return v;
  const t = v as { toDate?: () => Date };
  return t.toDate ? t.toDate().toISOString() : new Date(v as number).toISOString();
}

const zeroMastery = () => Object.fromEntries(TOPIC_IDS.map((t) => [t, 0])) as Record<TopicId, number>;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

async function ctx() {
  const [s, u] = await Promise.all([sdk(), currentUser()]);
  return { ...s, uid: u.uid };
}

async function getData(s: Sdk, path: string): Promise<Doc | null> {
  const snap = await s.fs.getDoc(s.fs.doc(s.db, path));
  return snap.exists() ? (snap.data() as Doc) : null;
}

async function list(s: Sdk, path: string, ...where: [string, "==", unknown][]) {
  const ref = s.fs.collection(s.db, path);
  const q = where.length ? s.fs.query(ref, ...where.map((w) => s.fs.where(...w))) : ref;
  return (await s.fs.getDocs(q)).docs.map((d): Doc & { id: string } => ({ ...(d.data() as Doc), id: d.id }));
}

// ---------- hujjat → ekran turlari ----------

function toClass(id: string, d: Doc, subs: Doc[] = [], hwCount = 0): SchoolClass {
  const ids = (d.student_ids as string[] | undefined) ?? [];
  const scored = subs.map((x) => x.score).filter((x): x is number => typeof x === "number");
  return {
    id,
    name: String(d.name ?? ""),
    subject: (d.subject as SchoolClass["subject"]) ?? "Matematika",
    teacher_id: String(d.teacher_id ?? ""),
    join_code: String(d.join_code ?? ""),
    student_count: ids.length,
    grade: Number(d.grade ?? 0),
    avg_score: Math.round(mean(scored) * 10) / 10,
    submission_rate: ids.length && hwCount ? Math.min(1, subs.length / (ids.length * hwCount)) : 0,
    trend: [],
  };
}

function toHomework(cid: string, id: string, d: Doc, className = "", assigned = 0, subs: Doc[] = []): Homework {
  const scored = subs.map((x) => x.score).filter((x): x is number => typeof x === "number");
  return {
    id: join(cid, id),
    class_id: cid,
    target_class_name: className,
    teacher_id: String(d.teacher_id ?? ""),
    teacher_name: String(d.teacher_name ?? ""),
    title: String(d.title ?? ""),
    description: (d.description as string | null) ?? null,
    subject: (d.subject as Homework["subject"]) ?? "Matematika",
    kind: (d.kind as Homework["kind"]) ?? "homework",
    topic_id: (d.topic_id as TopicId | undefined) ?? undefined,
    status: "published",
    workflow_status: subs.length && subs.every((x) => x.status === "checked") ? "checked" : "published",
    // o'quvchiga faqat misol matnlari; javoblar homeworks/{id}/private/key da (faqat o'qituvchi)
    approved_answer_key: {
      problems: ((d.problems as { problem_number: string; problem_text: string }[] | undefined) ?? []).map((p) => ({
        problem_number: p.problem_number, problem_text: p.problem_text, correct_answer: "", solution_steps: [], unreadable_parts: [], confidence: 1,
      })),
    },
    answer_key_approved: true,
    max_score: 5,
    deadline: (d.deadline as string | null) ?? null,
    allow_resubmission: true,
    created_at: iso(d.created_at),
    published_at: iso(d.created_at),
    assigned_count: assigned,
    submitted_count: subs.length,
    avg_score: scored.length ? Math.round(mean(scored) * 10) / 10 : null,
  };
}

function toSubmission(cid: string, id: string, d: Doc, urls?: string[]): Submission {
  const problems = (d.problems as EvaluatedProblem[] | undefined) ?? [];
  const count = (st: string) => problems.filter((p) => p.status === st).length;
  return {
    id: join(cid, id),
    homework_id: join(cid, String(d.homework_id ?? "")),
    homework_title: String(d.homework_title ?? "Vazifa"),
    student_id: String(d.student_id ?? ""),
    student_name: String(d.student_name ?? ""),
    class_id: cid,
    status: (d.status as Submission["status"]) ?? "submitted",
    score: typeof d.score === "number" ? d.score : null,
    total_problems: Number(d.total_problems ?? problems.length),
    correct_count: Number(d.correct_count ?? count("correct")),
    incorrect_count: Number(d.incorrect_count ?? count("incorrect")),
    missing_count: Number(d.missing_count ?? count("missing")),
    uncertain_count: Number(d.uncertain_count ?? count("uncertain")),
    problems,
    general_feedback: String(d.general_feedback ?? ""),
    submitted_at: iso(d.submitted_at),
    late: Boolean(d.late),
    image_seed: 5,
    page_urls: urls,
  };
}

function toStudent(id: string, name: string, cid: string, subs: Submission[], color?: string): Student {
  const scored = subs.map((x) => x.score).filter((x): x is number => x != null);
  const last = [...subs].sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))[0];
  const avg = Math.round(mean(scored) * 10) / 10;
  return {
    id,
    full_name: name,
    class_id: cid,
    avatar_color: color ?? "#E8572A",
    avg_score: avg,
    streak: 0,
    last_active: last?.submitted_at ?? new Date(0).toISOString(),
    last_submission_title: last?.homework_title ?? null,
    status: !subs.length ? "inactive" : avg >= 4.5 ? "excellent" : avg && avg < 3 ? "declining" : "steady",
    trend: scored.slice(-12),
    mastery: zeroMastery(),
    missed_count: 0,
    xp: subs.length * 20,
  };
}

const overdue = (h: Homework) => !!h.deadline && new Date(h.deadline).getTime() < Date.now();

// ---------- yig'ma o'qishlar ----------

async function teacherClasses(s: Sdk, uid: string) {
  return list(s, "classes", ["teacher_id", "==", uid]);
}

async function classBundle(s: Sdk, cid: string) {
  const cls = await getData(s, `classes/${cid}`);
  if (!cls) throw new Error("Sinf topilmadi");
  const [hws, subs] = await Promise.all([list(s, `classes/${cid}/homeworks`), list(s, `classes/${cid}/submissions`)]);
  return { cls, hws, subs };
}

async function studentTasks(): Promise<StudentTask[]> {
  const s = await ctx();
  const me = (await getData(s, `users/${s.uid}`)) ?? {};
  const out: StudentTask[] = [];
  for (const cid of (me.class_ids as string[] | undefined) ?? []) {
    const cls = await getData(s, `classes/${cid}`);
    if (!cls) continue;
    const [hws, subs] = await Promise.all([
      list(s, `classes/${cid}/homeworks`),
      list(s, `classes/${cid}/submissions`, ["student_id", "==", s.uid]),
    ]);
    for (const h of hws) {
      const targets = (h.student_ids as string[] | undefined) ?? [];
      if (targets.length && !targets.includes(s.uid)) continue;
      const hw = toHomework(cid, h.id, h, String(cls.name ?? ""));
      const raw = subs.find((x) => x.homework_id === h.id);
      const sub = raw ? toSubmission(cid, raw.id, raw) : undefined;
      out.push({
        homework: hw,
        submission: sub,
        state: sub ? (sub.score != null ? "graded" : "checking") : overdue(hw) ? "overdue" : "new",
      });
    }
  }
  return out.sort((a, b) => b.homework.created_at.localeCompare(a.homework.created_at));
}

async function submissionWithPages(id: string) {
  const s = await sdk();
  const [cid, sid] = split(id);
  const d = await getData(s, `classes/${cid}/submissions/${sid}`);
  if (!d) throw new Error("Topshiriq topilmadi");
  const urls = ((d.pages as unknown[] | undefined) ?? []).length ? await pageUrls(cid, sid).catch(() => []) : [];
  return toSubmission(cid, sid, d, urls);
}

// ---------- API ----------

export const cloudApi: Api = {
  ...mockApi,

  async getMe() {
    const s = await ctx();
    const me = (await getData(s, `users/${s.uid}`)) ?? {};
    const t: Teacher = {
      id: s.uid, full_name: String(me.full_name ?? ""), role: "teacher", school: String(me.school ?? ""),
      subjects: ["Matematika"], plan: "free", checks_used: 0, checks_limit: 300, avatar_color: me.avatar_color as string | undefined,
    };
    return t;
  },

  async getTeacherDashboard() {
    const [base, me] = await Promise.all([mockApi.getTeacherDashboard(), cloudApi.getMe()]);
    const s = await ctx();
    const classes = await teacherClasses(s, s.uid);
    const bundles = await Promise.all(classes.map((c) => classBundle(s, c.id)));
    const subs = bundles.flatMap((b) => b.subs);
    const scored = subs.map((x) => x.score).filter((x): x is number => typeof x === "number");
    const waiting = subs.filter((x) => x.status !== "checked").length;
    const assigned = bundles.reduce((a, b) => a + b.hws.length * ((b.cls.student_ids as string[]) ?? []).length, 0);
    const deadlines = bundles
      .flatMap((b, i) => b.hws.map((h) => toHomework(classes[i].id, h.id, h, String(b.cls.name ?? ""))))
      .filter((h) => h.deadline && new Date(h.deadline).getTime() > Date.now())
      .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
    return {
      ...base,
      teacher: me,
      summary_line: classes.length ? `${subs.length} ta ish topshirildi, ${waiting} tasi baho kutyapti` : "Birinchi sinfingizni yarating",
      saved_minutes_week: subs.length * 3,
      saved_minutes_prev_week: 0,
      kpis: {
        checked: { value: subs.length - waiting, trend: [] },
        avg_score: { value: Math.round(mean(scored) * 10) / 10, trend: [] },
        submission_rate: { value: assigned ? Math.min(1, subs.length / assigned) : 0, trend: [] },
        to_review: { value: waiting, trend: [] },
      },
      jobs: [],
      attention: [],
      hardest_topics: [],
      deadlines,
      activity: [],
    };
  },

  async getClasses() {
    const s = await ctx();
    const classes = await teacherClasses(s, s.uid);
    return Promise.all(
      classes.map(async (c) => {
        const [hws, subs] = await Promise.all([list(s, `classes/${c.id}/homeworks`), list(s, `classes/${c.id}/submissions`)]);
        return toClass(c.id, c, subs, hws.length);
      }),
    );
  },

  async createClass(input) {
    const c = await cloud<Doc & { id: string }>("/classes", input);
    return toClass(c.id, c);
  },

  async getClassDetail(id): Promise<ClassDetail> {
    const s = await sdk();
    const { cls, hws, subs } = await classBundle(s, id);
    const names = (cls.students as Record<string, string> | undefined) ?? {};
    const ids = (cls.student_ids as string[] | undefined) ?? [];
    const subsT = subs.map((x) => toSubmission(id, x.id, x));
    const homeworks = hws
      .map((h) => toHomework(id, h.id, h, String(cls.name ?? ""), ids.length, subs.filter((x) => x.homework_id === h.id)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const students = ids.map((sid) => toStudent(sid, names[sid] ?? "O'quvchi", id, subsT.filter((x) => x.student_id === sid)));
    const gradebook: GradebookCell[] = homeworks.flatMap((h) =>
      ids.map((sid) => {
        const sub = subsT.find((x) => x.homework_id === h.id && x.student_id === sid);
        return { homework_id: h.id, student_id: sid, score: sub?.score ?? null, late: sub?.late ?? false, missing: !sub && overdue(h) };
      }),
    );
    return { cls: toClass(id, cls, subs, hws.length), students, homeworks, gradebook, heatmap: [] };
  },

  async getClassStudents(classId) {
    return (await cloudApi.getClassDetail(classId)).students;
  },

  async getClassAiSummary() {
    return "Sinf bo'yicha xulosa uchun hali yetarli ma'lumot yo'q: bir nechta vazifa tekshirilgach paydo bo'ladi.";
  },

  async getStudentProfile(id): Promise<StudentProfileData> {
    const s = await ctx();
    const classes = await teacherClasses(s, s.uid);
    const c = classes.find((x) => ((x.student_ids as string[] | undefined) ?? []).includes(id));
    if (!c) throw new Error("O'quvchi topilmadi");
    const raw = await list(s, `classes/${c.id}/submissions`, ["student_id", "==", id]);
    const subs = raw.map((x) => toSubmission(c.id, x.id, x)).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    const name = ((c.students as Record<string, string> | undefined) ?? {})[id] ?? "O'quvchi";
    return {
      student: toStudent(id, name, c.id, subs),
      class_name: String(c.name ?? ""),
      class_avg_mastery: zeroMastery(),
      grade_history: subs.filter((x) => x.score != null).reverse().map((x) => ({ week: x.submitted_at.slice(5, 10), score: x.score! })),
      ai_summary: subs.length ? `${subs.length} ta ish topshirgan.` : "Hali ish topshirmagan.",
      weak_topics: [],
      submissions: subs,
    };
  },

  getSubmission: submissionWithPages,
  getResult: submissionWithPages,

  async updateSubmissionScore(id, score) {
    const s = await sdk();
    const [cid, sid] = split(id);
    await s.fs.updateDoc(s.fs.doc(s.db, `classes/${cid}/submissions/${sid}`), { score, status: "checked", checked_at: new Date().toISOString() });
    return submissionWithPages(id);
  },

  async publishHomework(input) {
    const s = await ctx();
    const me = (await getData(s, `users/${s.uid}`)) ?? {};
    const created: Homework[] = [];
    const names: string[] = [];
    let recipients = 0;
    for (const cid of input.class_ids) {
      const cls = await getData(s, `classes/${cid}`);
      if (!cls) continue;
      const doc = {
        class_id: cid, teacher_id: s.uid, teacher_name: String(me.full_name ?? ""), title: input.title,
        description: input.description || null, subject: input.subject, kind: input.kind, topic_id: input.topic_id ?? null,
        deadline: input.deadline || null, student_ids: input.student_ids, status: "published", created_at: new Date().toISOString(),
        problems: input.problems.map((p) => ({ problem_number: p.problem_number, problem_text: p.problem_text })),
      };
      const ref = await s.fs.addDoc(s.fs.collection(s.db, `classes/${cid}/homeworks`), doc);
      // javoblar alohida: o'quvchi ko'rmaydi
      await s.fs.setDoc(s.fs.doc(s.db, `classes/${cid}/homeworks/${ref.id}/private/key`), { problems: input.problems });
      const n = input.student_ids.length || ((cls.student_ids as string[] | undefined) ?? []).length;
      recipients += n;
      names.push(String(cls.name ?? ""));
      created.push(toHomework(cid, ref.id, doc, String(cls.name ?? ""), n));
    }
    if (!created.length) throw new Error("Sinf tanlanmagan");
    return { homework: created[0], recipients, class_names: names };
  },

  async getStudentHome() {
    const [base, tasks, s] = await Promise.all([mockApi.getStudentHome(), studentTasks(), ctx()]);
    const me = (await getData(s, `users/${s.uid}`)) ?? {};
    const subs = tasks.flatMap((t) => (t.submission ? [t.submission] : []));
    const cid = ((me.class_ids as string[] | undefined) ?? [])[0] ?? "";
    const st = toStudent(s.uid, String(me.full_name ?? ""), cid, subs, me.avatar_color as string | undefined);
    return {
      ...base,
      me: { ...st, level: 1, level_progress: Math.min(1, st.xp / 100), next_level_xp: 100, plan: "free", freeze_available: false },
      main_task: tasks.filter((t) => t.state === "new").sort((a, b) => (a.homework.deadline ?? "9").localeCompare(b.homework.deadline ?? "9"))[0] ?? null,
      recent_results: subs.filter((x) => x.status === "checked").slice(0, 3),
      mistakes_count: 0,
      today_minutes: 0,
      growth_percent: 0,
      week_activity: base.week_activity.map((d) => ({ ...d, minutes: 0 })),
    };
  },

  getStudentTasks: studentTasks,

  async getStudentTask(id) {
    const t = (await studentTasks()).find((x) => x.homework.id === id);
    if (!t) throw new Error("Vazifa topilmadi");
    return t;
  },

  async submitTask(id, payload) {
    const s = await ctx();
    const [cid, hid] = split(id);
    const [hw, me] = await Promise.all([getData(s, `classes/${cid}/homeworks/${hid}`), getData(s, `users/${s.uid}`)]);
    if (!hw) throw new Error("Vazifa topilmadi");
    const keys: string[] = [];
    for (const f of payload.files ?? []) keys.push(await uploadImage(f));
    const deadline = hw.deadline as string | null;
    const doc = {
      homework_id: hid, homework_title: String(hw.title ?? ""), student_id: s.uid, student_name: String(me?.full_name ?? ""),
      class_id: cid, status: "submitted", pages: keys.map((key) => ({ key })), answers: payload.answers ?? null,
      submitted_at: new Date().toISOString(), late: !!deadline && new Date(deadline).getTime() < Date.now(),
    };
    const sid = `${hid}_${s.uid}`;
    const ref = s.fs.doc(s.db, `classes/${cid}/submissions/${sid}`);
    const prev = await s.fs.getDoc(ref).catch(() => null);
    if (prev?.exists()) {
      // qayta topshirish (hali baholanmagan bo'lsa): AI hisobini ham tozalaymiz — yana tekshiriladi
      await s.fs.updateDoc(ref, {
        pages: doc.pages, answers: doc.answers, submitted_at: doc.submitted_at, late: doc.late,
        ai_tries: s.fs.deleteField(), ai_error: s.fs.deleteField(),
      });
    } else {
      await s.fs.setDoc(ref, doc);
    }
    return toSubmission(cid, sid, doc);
  },

  async joinClass(code) {
    return cloud<{ class_id: string; class_name: string; teacher_name: string }>("/classes/join", { code });
  },
  async lookupClass(code) {
    return cloud<{ class_id: string; class_name: string; teacher_name: string }>(`/classes/lookup?code=${encodeURIComponent(code)}`);
  },
  async linkChild(code) {
    await cloud("/parents/link", { code });
    return { ok: true as const };
  },
  async getParentCode() {
    const s = await ctx();
    return String((await getData(s, `users/${s.uid}`))?.parent_code ?? "");
  },

  async getNotifications(role): Promise<AppNotification[]> {
    const s = await ctx();
    const q = s.fs.query(s.fs.collection(s.db, `users/${s.uid}/notifications`), s.fs.orderBy("at", "desc"), s.fs.limit(50));
    return (await s.fs.getDocs(q)).docs.map((d) => {
      const x = d.data() as Doc;
      return {
        id: d.id, role: (x.role as AppNotification["role"]) ?? role, kind: (x.kind as AppNotification["kind"]) ?? "new_task",
        title: String(x.title ?? ""), body: String(x.body ?? ""), at: iso(x.at), read: Boolean(x.read), href: String(x.href ?? "/"),
      };
    });
  },
  async markNotificationRead(id) {
    const s = await ctx();
    await s.fs.updateDoc(s.fs.doc(s.db, `users/${s.uid}/notifications/${id}`), { read: true });
  },
  async markAllNotificationsRead(role) {
    const s = await ctx();
    const unread = (await cloudApi.getNotifications(role)).filter((n) => !n.read);
    await Promise.all(unread.map((n) => s.fs.updateDoc(s.fs.doc(s.db, `users/${s.uid}/notifications/${n.id}`), { read: true })));
  },

  async search(q) {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const classes = await cloudApi.getClasses();
    return classes
      .filter((c) => c.name.toLowerCase().includes(s))
      .map((c) => ({ id: c.id, kind: "class" as const, title: c.name, subtitle: `${c.student_count} o'quvchi`, href: `/teacher/classes/${c.id}` }));
  },
};
