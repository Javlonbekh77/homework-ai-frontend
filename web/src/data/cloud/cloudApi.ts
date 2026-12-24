/**
 * Haqiqiy baza: Firestore (matnlar va siqilgan rasmlar), serversiz. Ruxsatlar: firebase/firestore.rules.
 *
 * Bu bosqichda ulangan: kirish, sinflar, sinfga qo'shilish, vazifa berish, topshirish (rasm bilan),
 * natija, o'qituvchi bahosi, bildirishnomalar, ota-onani bog'lash.
 * Tayyor kontent (mavzular, savollar bazasi, umumiy mashqlar) ilova bilan birga keladi; shaxsiy ma'lumotlarning hammasi
 * bazadan. Hali yo'q imkoniyatlar (to'lov, reyting) bo'sh yoki "tez orada" — namuna ma'lumot ko'rsatilmaydi.
 *
 * ID'lar: vazifa va topshiriq yo'li sinfga bog'liq, shuning uchun ID = "{classId}~{docId}".
 */
import type { Api } from "@/data/api/Api";
import { fromAiJob, mockApi } from "@/data/api/mockApi";
import { aiCheck, type AiJob } from "@/data/api/aiCheck";
import { TOPIC_IDS, topicName } from "@/data/mock/topics";
import type {
  AppNotification, ClassDetail, EvaluatedProblem, GradebookCell, Homework, JobResultRow, OmrTest, Paper, ParentChild, PracticeQuestion, Question, SchoolClass, Student, StudentProfileData,
  StudentTask, Submission, Teacher, TopicId,
} from "@/data/types";
import { sdk, type Sdk } from "./sdk";
import { currentUser } from "./session";
import { cleanCode, randomCode } from "./codes";
import { compress, pageUrls } from "./images";
import { jsonSize, listPersonal, MAX_JSON, readPersonal, removePersonal, writePersonal } from "./personal";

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

/** oʻqituvchi ismi bilan qoʻshgan oʻquvchi: hisobi yoʻq, xabar yuborilmaydi */
const isManual = (id: string) => id.startsWith("m_");
const idsOf = (cls: Doc) => (cls.student_ids as string[] | undefined) ?? [];
/** sinfdagi oʻquvchilarning ishlari: birlashtirilib chiqarilganlarning asl nusxalari va takroriy ishlar hisobga kirmaydi */
const counted = <T extends Doc>(cls: Doc, subs: T[]) => subs.filter((x) => !x.extra && idsOf(cls).includes(String(x.student_id)));

/** sinfdan chiqarilgan (birlashtirilgan) hisob sinfni koʻrmaydi — bu xato emas */
async function ifAllowed<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if ((e as { code?: string }).code === "permission-denied") return null;
    throw e;
  }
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
    account_count: ids.filter((x) => !isManual(x)).length,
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
    manual: isManual(id),
  };
}

const overdue = (h: Homework) => !!h.deadline && new Date(h.deadline).getTime() < Date.now();

// ---------- baho va xabarlar ----------

/** Masalalar holatidan hisob va baho (backend/app/cloud/worker.py::grade bilan bir xil) */
function tally(problems: EvaluatedProblem[]) {
  const n = (st: string) => problems.filter((p) => p.status === st).length;
  const correct = n("correct");
  const pct = problems.length ? (correct * 100) / problems.length : 0;
  return {
    total_problems: problems.length, correct_count: correct, incorrect_count: n("incorrect"), missing_count: n("missing"), uncertain_count: n("uncertain"),
    score: pct >= 86 ? 5 : pct >= 71 ? 4 : pct >= 56 ? 3 : 2,
    status: n("uncertain") ? "needs_review" : "checked",
  };
}

const note = (class_id: string, kind: AppNotification["kind"], title: string, body: string, href: string) => ({
  class_id, role: "student", kind, title: title.slice(0, 120), body: body.slice(0, 300), href, read: false, at: new Date().toISOString(),
});

// ---------- o'qituvchi suratga olgan ishlar (lokal AI) ----------

interface SavedJob { class_id: string; job?: AiJob; saved?: boolean }
const savingJobs = new Set<string>();

/** Tayyor tekshiruv: natijalar bazaga — sinf jurnali, o'quvchi va ota-ona ham ko'radi */
async function saveJob(j: AiJob) {
  if (savingJobs.has(j.id)) return;
  savingJobs.add(j.id);
  try {
    const meta = await readPersonal<SavedJob>(`job_${j.id}`);
    if (!meta || meta.saved) return;
    const s = await ctx();
    const cid = meta.class_id;
    const cls = await getData(s, `classes/${cid}`);
    if (!cls) return;
    const names = (cls.students as Record<string, string> | undefined) ?? {};
    const rows = (j.results ?? []).filter((r) => !r.error && names[r.student_id]);
    const at = new Date().toISOString();
    if (rows.length) {
      const b = s.fs.writeBatch(s.db);
      b.set(s.fs.doc(s.db, `classes/${cid}/homeworks/${j.id}`), {
        class_id: cid, teacher_id: s.uid, teacher_name: String(cls.teacher_name ?? ""), title: j.title, description: null, subject: cls.subject ?? "Matematika",
        kind: j.kind, topic_id: null, deadline: null, student_ids: rows.map((r) => r.student_id), status: "published", created_at: at, problems: [],
      });
      for (const r of rows) {
        const problems = r.detail.map((d): EvaluatedProblem =>
          "problem_number" in d
            ? d
            : { problem_number: d.question, expected_answer: d.expected, student_answer: d.answer, student_steps: [], status: d.status as EvaluatedProblem["status"], errors: [], unreadable_parts: [], feedback: "", confidence: d.status === "uncertain" ? 0.5 : 0.95 },
        );
        b.set(s.fs.doc(s.db, `classes/${cid}/submissions/${j.id}_${r.student_id}`), {
          homework_id: j.id, homework_title: j.title, student_id: r.student_id, student_name: names[r.student_id], class_id: cid, pages: [],
          problems, ...tally(problems), score: r.score, general_feedback: "", submitted_at: j.started_at || at, checked_at: at, checked_by: "ai", late: false,
        });
        if (!isManual(r.student_id)) b.set(s.fs.doc(s.fs.collection(s.db, `users/${r.student_id}/notifications`)), note(cid, "result", "Natija tayyor", `${j.title}: ${r.score} baho`, `/student/results/${join(cid, `${j.id}_${r.student_id}`)}`));
      }
      await b.commit();
    }
    // rasm ustidagi belgilar kompyuterdagi rasmga bog'liq: bazaga faqat natija yoziladi
    const slim = { ...j, results: j.results?.map((r) => ({ ...r, pages: undefined })) };
    await writePersonal(`job_${j.id}`, { class_id: cid, saved: true, job: jsonSize(slim) < MAX_JSON ? slim : { ...slim, results: slim.results?.map((r) => ({ ...r, detail: [] })) } } satisfies SavedJob);
  } finally {
    savingJobs.delete(j.id);
  }
}

async function loadJob(id: string): Promise<AiJob> {
  try {
    const j = await aiCheck.getJob(id);
    if (j.stage === 3 && !j.error) await saveJob(j).catch((e: unknown) => console.warn("Natija bazaga yozilmadi", e));
    return j;
  } catch (e) {
    const saved = (await readPersonal<SavedJob>(`job_${id}`).catch(() => null))?.job; // kompyuter o'chiq: bazadagi natija
    if (saved) return saved;
    throw e;
  }
}

// ---------- yig'ma o'qishlar ----------

interface Merged { into: string; name: string; homework_ids: string[] }

async function teacherClasses(s: Sdk, uid: string) {
  return list(s, "classes", ["teacher_id", "==", uid]);
}

async function classBundle(s: Sdk, cid: string) {
  const cls = await getData(s, `classes/${cid}`);
  if (!cls) throw new Error("Sinf topilmadi");
  const [hws, subs] = await Promise.all([list(s, `classes/${cid}/homeworks`), list(s, `classes/${cid}/submissions`)]);
  return { cls, hws, subs: counted(cls, subs) };
}

async function studentTasks(): Promise<StudentTask[]> {
  const s = await ctx();
  const me = (await getData(s, `users/${s.uid}`)) ?? {};
  return tasksOf(s, s.uid, (me.class_ids as string[] | undefined) ?? []);
}

async function tasksOf(s: Sdk, uid: string, classIds: string[]): Promise<StudentTask[]> {
  const out: StudentTask[] = [];
  for (const cid of classIds) {
    const cls = await ifAllowed(getData(s, `classes/${cid}`));
    if (!cls) continue;
    const [hws, subs] = await Promise.all([
      list(s, `classes/${cid}/homeworks`),
      list(s, `classes/${cid}/submissions`, ["student_id", "==", uid]),
    ]);
    for (const h of hws) {
      const targets = (h.student_ids as string[] | undefined) ?? [];
      const raw = subs.find((x) => x.homework_id === h.id && !x.extra) ?? subs.find((x) => x.homework_id === h.id);
      if (targets.length && !targets.includes(uid) && !raw) continue;
      const hw = toHomework(cid, h.id, h, String(cls.name ?? ""));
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
  const keys = ((d.pages as { key: string }[] | undefined) ?? []).map((p) => p.key);
  const urls = keys.length ? await pageUrls(cid, sid, keys).catch(() => []) : [];
  return toSubmission(cid, sid, d, urls);
}

// ---------- API ----------

/** O'qituvchi qarori: misol holati, hisob va baho birga yangilanadi */
async function setProblem(id: string, status: EvaluatedProblem["status"]) {
  const s = await sdk();
  const cut = id.lastIndexOf(SEP);
  const [cid, sid] = split(id.slice(0, cut));
  const ref = s.fs.doc(s.db, `classes/${cid}/submissions/${sid}`);
  await s.fs.runTransaction(s.db, async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d) throw new Error("Topshiriq topilmadi");
    const problems = (d.problems as EvaluatedProblem[]).map((p, i) => (i === Number(id.slice(cut + 1)) ? { ...p, status } : p));
    tx.update(ref, { problems, ...tally(problems), checked_at: new Date().toISOString() });
  });
}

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
      attention: bundles
        .flatMap((b, i) => {
          const names = (b.cls.students as Record<string, string> | undefined) ?? {};
          return ((b.cls.student_ids as string[] | undefined) ?? []).map((sid) =>
            toStudent(sid, names[sid] ?? "O'quvchi", classes[i].id, b.subs.filter((x) => x.student_id === sid).map((x) => toSubmission(classes[i].id, x.id, x))));
        })
        .filter((st) => st.status === "declining")
        .sort((a, b) => a.avg_score - b.avg_score)
        .slice(0, 5)
        .map((st) => ({ student: st, reason: `Oʻrtacha bahosi ${st.avg_score.toFixed(1).replace(".", ",")}`, tone: "ember" as const })),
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
        return toClass(c.id, c, counted(c, subs), hws.length);
      }),
    );
  },

  async createClass(input) {
    const s = await ctx();
    const me = (await getData(s, `users/${s.uid}`)) ?? {};
    const teacher_name = String(me.full_name ?? "");
    const name = input.name.trim();
    const join_code = `${name.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 3) || "SC"}-${randomCode(6)}`;
    const ref = s.fs.doc(s.fs.collection(s.db, "classes"));
    const doc = {
      name, subject: input.subject, grade: input.grade, teacher_id: s.uid, teacher_name, join_code,
      student_ids: [], students: {}, created_at: new Date().toISOString(),
    };
    const b = s.fs.writeBatch(s.db);
    b.set(ref, doc);
    b.set(s.fs.doc(s.db, "joinCodes", join_code), { class_id: ref.id, class_name: name, teacher_name });
    await b.commit();
    return toClass(ref.id, doc);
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
    const merged = Object.entries((cls.merged as Record<string, Merged> | undefined) ?? {}).map(([mid, m]) => ({ id: mid, name: m.name, into: m.into }));
    return { cls: toClass(id, cls, subs, hws.length), students, homeworks, gradebook, heatmap: [], merged };
  },

  async addStudents(classId, input) {
    const s = await ctx();
    const names = input.map((n) => n.trim().slice(0, 60)).filter(Boolean);
    if (!names.length) return;
    const ids = names.map(() => `m_${randomCode(10)}`);
    await s.fs.updateDoc(s.fs.doc(s.db, `classes/${classId}`), {
      student_ids: s.fs.arrayUnion(...ids), ...Object.fromEntries(ids.map((id, i) => [`students.${id}`, names[i]])),
    });
  },

  async mergeStudents(classId, keep, drop) {
    const s = await ctx();
    const path = `classes/${classId}`;
    const cls = await getData(s, path);
    if (!cls || keep === drop || !idsOf(cls).includes(keep) || !idsOf(cls).includes(drop)) throw new Error("Oʻquvchi topilmadi");
    if (isManual(keep) && !isManual(drop)) throw new Error("Hisobi bor oʻquvchi qolishi kerak");
    const names = cls.students as Record<string, string>;
    const [mine, theirs, hws] = await Promise.all([
      list(s, `${path}/submissions`, ["student_id", "==", keep]), list(s, `${path}/submissions`, ["student_id", "==", drop]), list(s, `${path}/homeworks`),
    ]);
    // 1) ishlar nusxasi qolgan oʻquvchi nomiga (rasmlari bilan); asl yozuvlar joyida qoladi
    const taken = new Set(mine.filter((x) => x.merged_from !== drop).map((x) => x.homework_id));
    for (const x of [...theirs].sort((a, b) => Number(!!a.extra) - Number(!!b.extra))) {
      const { id, extra: _e, ...doc } = x;
      const extra = taken.has(x.homework_id); // ikkalasi ham topshirgan: ikkinchisi oʻquvchi sahifasida alohida turadi
      taken.add(x.homework_id);
      const ref = s.fs.doc(s.db, `${path}/submissions/${extra ? `${id}_${keep}` : `${String(x.homework_id)}_${keep}`}`);
      const pages = await s.fs.getDocs(s.fs.collection(s.db, `${path}/submissions/${id}/pages`));
      const b = s.fs.writeBatch(s.db);
      b.set(ref, { ...doc, student_id: keep, student_name: names[keep], status: x.status === "checking" ? "submitted" : x.status, merged_from: drop, ...(extra ? { extra: true } : {}) });
      pages.docs.forEach((p) => b.set(s.fs.doc(ref, "pages", p.id), p.data()));
      await b.commit();
    }
    // 2) sinf roʻyxati: hammasi koʻchgandan keyin
    const targeted = hws.filter((h) => ((h.student_ids as string[] | undefined) ?? []).includes(drop) && !(h.student_ids as string[]).includes(keep));
    const b = s.fs.writeBatch(s.db);
    targeted.forEach((h) => b.update(s.fs.doc(s.db, `${path}/homeworks/${h.id}`), { student_ids: s.fs.arrayUnion(keep) }));
    b.update(
      s.fs.doc(s.db, path), "student_ids", s.fs.arrayRemove(drop), new s.fs.FieldPath("students", drop), s.fs.deleteField(),
      new s.fs.FieldPath("merged", drop), { into: keep, name: names[drop], homework_ids: targeted.map((h) => h.id) } satisfies Merged,
    );
    await b.commit();
  },

  async splitStudent(classId, dropped) {
    const s = await ctx();
    const path = `classes/${classId}`;
    const m = ((await getData(s, path))?.merged as Record<string, Merged> | undefined)?.[dropped];
    if (!m) throw new Error("Oʻquvchi topilmadi");
    const b = s.fs.writeBatch(s.db);
    b.update(
      s.fs.doc(s.db, path), "student_ids", s.fs.arrayUnion(dropped), new s.fs.FieldPath("students", dropped), m.name,
      new s.fs.FieldPath("merged", dropped), s.fs.deleteField(),
    );
    m.homework_ids.forEach((h) => b.update(s.fs.doc(s.db, `${path}/homeworks/${h}`), { student_ids: s.fs.arrayRemove(m.into) }));
    await b.commit();
    // endi nusxalar kerak emas: asli oʻz egasida
    const copies = (await list(s, `${path}/submissions`, ["student_id", "==", m.into])).filter((x) => x.merged_from === dropped);
    for (const x of copies) {
      const pages = await s.fs.getDocs(s.fs.collection(s.db, `${path}/submissions/${x.id}/pages`));
      const d = s.fs.writeBatch(s.db);
      pages.docs.forEach((p) => d.delete(p.ref));
      d.delete(s.fs.doc(s.db, `${path}/submissions/${x.id}`));
      await d.commit();
    }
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
    const out = await submissionWithPages(id);
    if (!isManual(out.student_id)) await s.fs.addDoc(s.fs.collection(s.db, `users/${out.student_id}/notifications`), note(cid, "result", "O'qituvchi baho qo'ydi", `${out.homework_title}: ${score} baho`, `/student/results/${id}`)).catch(() => undefined);
    return out;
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
      const all = input.student_ids.length ? input.student_ids : idsOf(cls);
      const to = all.filter((x) => !isManual(x)); // hisobi yoʻqlarga ilovada boradigan joy yoʻq
      const n = to.length;
      if (n) {
        const b = s.fs.writeBatch(s.db);
        for (const sid of to) b.set(s.fs.doc(s.fs.collection(s.db, `users/${sid}/notifications`)), note(cid, "new_task", "Yangi vazifa", input.title, "/student/tasks"));
        await b.commit().catch(() => undefined); // xabar yozilmasa ham vazifa berilgan
      }
      recipients += n;
      names.push(String(cls.name ?? ""));
      created.push(toHomework(cid, ref.id, doc, String(cls.name ?? ""), all.length));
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
      mistakes_count: subs.reduce((a, x) => a + x.incorrect_count, 0),
      badges: base.badges.map((b) => ({ ...b, earned: false })),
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
    const files = payload.files ?? [];
    if (files.length > 10) throw new Error("Bir vazifaga 10 tagacha rasm");
    const pages = await Promise.all(files.map(compress));
    const deadline = hw.deadline as string | null;
    const doc = {
      homework_id: hid, homework_title: String(hw.title ?? ""), student_id: s.uid, student_name: String(me?.full_name ?? ""),
      class_id: cid, status: "submitted", pages: pages.map((_, i) => ({ key: `fs:${i}` })), answers: payload.answers ?? null,
      submitted_at: new Date().toISOString(), late: !!deadline && new Date(deadline).getTime() < Date.now(),
    };
    const sid = `${hid}_${s.uid}`;
    const ref = s.fs.doc(s.db, `classes/${cid}/submissions/${sid}`);
    const prev = await s.fs.getDoc(ref).catch(() => null);
    const b = s.fs.writeBatch(s.db); // topshiriq va rasmlari birga yoziladi
    if (prev?.exists()) {
      // qayta topshirish (hali baholanmagan bo'lsa): AI hisobini ham tozalaymiz — yana tekshiriladi
      b.update(ref, {
        pages: doc.pages, answers: doc.answers, submitted_at: doc.submitted_at, late: doc.late,
        ai_tries: s.fs.deleteField(), ai_error: s.fs.deleteField(),
      });
    } else {
      b.set(ref, doc);
    }
    pages.forEach((p, i) => b.set(s.fs.doc(ref, "pages", String(i)), { type: p.type, data: s.fs.Bytes.fromUint8Array(p.data) }));
    await b.commit();
    return toSubmission(cid, sid, doc);
  },

  async joinClass(code) {
    const found = await cloudApi.lookupClass(code);
    const s = await ctx();
    const me = (await getData(s, `users/${s.uid}`)) ?? {};
    if (((me.class_ids as string[] | undefined) ?? []).includes(found.class_id)) return found;
    const b = s.fs.writeBatch(s.db);
    b.set(s.fs.doc(s.db, `classes/${found.class_id}/joins/${s.uid}`), { code: cleanCode(code), at: new Date().toISOString() });
    b.update(
      s.fs.doc(s.db, `classes/${found.class_id}`),
      "student_ids", s.fs.arrayUnion(s.uid), new s.fs.FieldPath("students", s.uid), String(me.full_name ?? ""),
    );
    b.update(s.fs.doc(s.db, `users/${s.uid}`), { class_ids: s.fs.arrayUnion(found.class_id) });
    await b.commit();
    return found;
  },
  async lookupClass(code) {
    const c = cleanCode(code);
    const d = c ? await getData(await ctx(), `joinCodes/${c}`) : null;
    if (!d) throw new Error("Bunday kod topilmadi");
    return { class_id: String(d.class_id), class_name: String(d.class_name ?? ""), teacher_name: String(d.teacher_name ?? "") };
  },
  async linkChild(code) {
    const s = await ctx();
    const c = cleanCode(code);
    const d = c ? await getData(s, `parentCodes/${c}`) : null;
    if (!d) throw new Error("Bunday kod topilmadi");
    const kids = ((await getData(s, `users/${s.uid}`))?.child_ids as string[] | undefined) ?? [];
    if (!kids.includes(String(d.student_id))) {
      if (kids.length >= 10) throw new Error("10 tagacha farzand ulash mumkin");
      await s.fs.updateDoc(s.fs.doc(s.db, `users/${s.uid}`), { child_ids: s.fs.arrayUnion(d.student_id), link_code: c });
    }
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

  async getParentChildren() {
    const s = await ctx();
    const ids = ((await getData(s, `users/${s.uid}`))?.child_ids as string[] | undefined) ?? [];
    const kids = (await Promise.all(ids.map(async (id) => ({ id, d: await getData(s, `users/${id}`) })))).flatMap(({ id, d }) =>
      d ? [{ id, full_name: String(d.full_name ?? ""), avatar_color: d.avatar_color as string | undefined, class_ids: (d.class_ids as string[] | undefined) ?? [] }] : [],
    );
    const week = Date.now() - 7 * 864e5;
    return Promise.all(
      kids.map(async (k): Promise<ParentChild> => {
        const tasks = await tasksOf(s, k.id, k.class_ids);
        const subs = tasks.flatMap((x) => (x.submission ? [x.submission] : [])).sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
        const recent = subs.filter((x) => new Date(x.submitted_at).getTime() > week);
        const scored = subs.filter((x) => x.score != null);
        return {
          student: toStudent(k.id, k.full_name, k.class_ids[0] ?? "", subs, k.avatar_color),
          class_name: tasks[0]?.homework.target_class_name ?? "",
          weekly: {
            submitted: recent.length,
            assigned: tasks.filter((x) => new Date(x.homework.created_at).getTime() > week).length,
            avg: Math.round(mean(recent.flatMap((x) => (x.score == null ? [] : [x.score]))) * 10) / 10,
            note: "",
          },
          grade_history: scored.slice(-8).map((x) => ({ week: x.submitted_at.slice(5, 10).split("-").reverse().join("."), score: x.score! })),
          strong_topics: [],
          weak_topics: [],
          upcoming: tasks.filter((x) => x.state === "new").map((x) => x.homework),
          teacher_messages: [],
          plan: "free",
        };
      }),
    );
  },

  getPayments: async () => [],
  getLeaderboard: async () => [],
  getTutorSessions: async () => [],

  // ---------- o'qituvchi ko'rigi: AI ikkilangan misollar ----------
  async getReviewQueue() {
    const s = await ctx();
    const classes = await teacherClasses(s, s.uid);
    const subs = await Promise.all(classes.map(async (c) => ({ c, subs: await list(s, `classes/${c.id}/submissions`, ["status", "==", "needs_review"]) })));
    return subs.flatMap(({ c, subs: xs }) =>
      counted(c, xs).flatMap((x) =>
        ((x.problems as EvaluatedProblem[] | undefined) ?? []).flatMap((p, i) =>
          p.status !== "uncertain" ? [] : [{
            id: `${join(c.id, x.id)}${SEP}${i}`, submission_id: join(c.id, x.id), problem_index: i, student_name: String(x.student_name ?? ""), class_name: String(c.name ?? ""),
            homework_title: String(x.homework_title ?? ""), problem_number: p.problem_number, ai_read: p.student_answer || "—", expected_answer: p.expected_answer || "—",
            ai_suggestion: p.student_answer && p.student_answer === p.expected_answer ? ("correct" as const) : ("incorrect" as const), confidence: p.confidence, crop_seed: 0,
          }],
        ),
      ),
    );
  },
  async reviewItem(id, decision) {
    await setProblem(id, decision);
    return { remaining: (await cloudApi.getReviewQueue()).length };
  },
  undoReview: (item) => setProblem(item.id, "uncertain"),

  // ---------- suratga olib tekshirish (lokal AI) ----------
  async startCheckJob(input) {
    const real = Object.entries(input.files ?? {}).filter(([, f]) => f.length);
    if (!real.length) throw new Error("Avval ishlarni suratga oling");
    const s = await ctx();
    const cls = await getData(s, `classes/${input.class_id}`);
    if (!cls) throw new Error("Sinf topilmadi");
    const names = (cls.students as Record<string, string> | undefined) ?? {};
    const j = await aiCheck.createJob({
      kind: input.kind, title: input.title, class_name: String(cls.name ?? ""), answer_key: input.answer_key, question_count: input.question_count,
      students: real.map(([sid, files]) => ({ id: sid, name: names[sid] ?? "O'quvchi", files, key: input.keys_by_student?.[sid] })),
    });
    await writePersonal(`job_${j.id}`, { class_id: input.class_id } satisfies SavedJob);
    return fromAiJob(j);
  },
  getJob: async (id) => fromAiJob(await loadJob(id)),
  getJobs: async () => [],
  async getJobResults(id) {
    return ((await loadJob(id)).results ?? []).map((r): JobResultRow => ({
      student_id: r.student_id, student_name: r.student_name, score: r.score, correct: r.correct, total: r.total, uncertain: r.uncertain, detail: r.detail, pages: r.pages, error: r.error,
    }));
  },
  async analyzeSource(files, topicId, instruction) {
    if (!files.length) throw new Error("Avval sahifani suratga oling");
    return mockApi.analyzeSource(files, topicId, instruction); // haqiqiy rasm: lokal AI o'qiydi
  },

  // ---------- individual vazifa ----------
  async sendIndividualTask(draft, days) {
    const s = await ctx();
    const c = (await teacherClasses(s, s.uid)).find((x) => ((x.student_ids as string[] | undefined) ?? []).includes(draft.student_id));
    if (!c) throw new Error("O'quvchi topilmadi");
    await cloudApi.publishHomework({
      class_ids: [c.id], student_ids: [draft.student_id], title: `${topicName(draft.topic_id)}: shaxsiy mashq`, description: "", subject: (c.subject as Homework["subject"]) ?? "Matematika",
      kind: "homework", topic_id: draft.topic_id, deadline: new Date(Date.now() + (Number(days) || 1) * 864e5).toISOString(), variants: false,
      problems: draft.questions.map((q, i) => ({ problem_number: String(i + 1), problem_text: q.text, correct_answer: q.answer, solution_steps: [], unreadable_parts: [], confidence: 1, approved: true })),
    });
    return { ok: true as const };
  },

  // ---------- savollar bazasi: tayyor savollar + o'zi saqlaganlari ----------
  async getQuestions(f) {
    const [base, mine] = await Promise.all([mockApi.getQuestions(f), readPersonal<Question[]>("questions")]);
    const q = f.q?.toLowerCase().trim();
    const own = (mine ?? []).filter((x) =>
      (!f.topic_id || x.topic_id === f.topic_id) && (!f.skill_id || x.skill_id === f.skill_id) && (!f.status || x.status === f.status) &&
      (!f.difficulty || x.difficulty === f.difficulty) && (!q || x.text.toLowerCase().includes(q)));
    return [...own, ...base.filter((x) => !own.some((o) => o.id === x.id))];
  },
  async saveQuestions(qs) {
    const mine = (await readPersonal<Question[]>("questions")) ?? [];
    const add = qs.map((q) => ({ ...q, status: "approved" as const }));
    await writePersonal("questions", [...add, ...mine.filter((m) => !add.some((a) => a.id === m.id))].slice(0, 1000));
    return { ok: true as const };
  },

  // ---------- o'quvchi: o'z xatolari ustida mashq ----------
  async getPractice(mode) {
    if (mode !== "mistakes") return mockApi.getPractice(mode);
    const wrong = (await studentTasks()).flatMap((t) =>
      (t.submission?.problems ?? []).filter((p) => p.status === "incorrect" && p.expected_answer).map((p) => ({
        t, p, text: t.homework.approved_answer_key?.problems.find((k) => k.problem_number === p.problem_number)?.problem_text ?? "",
      })),
    ).filter((x) => x.text);
    return wrong.slice(0, 20).map(({ t, p, text }, i): PracticeQuestion => ({
      id: `${t.homework.id}-${p.problem_number}`, text, answer: p.expected_answer, topic: t.homework.title,
      explanation: p.feedback || p.errors[0]?.suggestion || `To'g'ri javob: ${p.expected_answer}`,
      options: [...new Set([p.expected_answer, p.student_answer, ...wrong.filter((_, k) => k !== i).map((w) => w.p.expected_answer)].filter(Boolean))].slice(0, 4),
    })).filter((q) => q.options!.length > 1);
  },
  getBadges: async () => (await mockApi.getBadges()).map((b) => ({ ...b, earned: false, progress: 0, earned_at: undefined })),
  pay: async () => { throw new Error("Toʻlov hali ulanmagan. Hozircha hamma imkoniyat bepul."); },

  // ---------- test blanklari ----------
  getOmrTests: async () => (await listPersonal<OmrTest>("omr_")).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
  async getOmrTest(id) {
    const t = await readPersonal<OmrTest>(`omr_${id}`);
    if (!t) throw new Error("Test topilmadi");
    return t;
  },
  async saveOmrTest(input) {
    const now = new Date().toISOString();
    const s = await sdk();
    const [prev, cls] = await Promise.all([input.id ? readPersonal<OmrTest>(`omr_${input.id}`) : null, input.class_id ? getData(s, `classes/${input.class_id}`) : null]);
    const t: OmrTest = { ...input, id: prev?.id ?? randomCode(6), class_name: String(cls?.name ?? ""), created_at: prev?.created_at ?? now, updated_at: now };
    await writePersonal(`omr_${t.id}`, t);
    return t;
  },
  deleteOmrTest: (id) => removePersonal(`omr_${id}`),

  // ---------- savollardan tuzilgan qogʻoz testlar ----------
  async getPaper(id) {
    const p = await readPersonal<Paper>(`paper_${id}`);
    if (!p) throw new Error("Test topilmadi");
    return p;
  },
  async savePaper(p) {
    await writePersonal(`paper_${p.id}`, p);
    return p;
  },
  deletePaper: (id) => removePersonal(`paper_${id}`),

  async search(q) {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const classes = await cloudApi.getClasses();
    return classes
      .filter((c) => c.name.toLowerCase().includes(s))
      .map((c) => ({ id: c.id, kind: "class" as const, title: c.name, subtitle: `${c.student_count} o'quvchi`, href: `/teacher/classes/${c.id}` }));
  },
};
