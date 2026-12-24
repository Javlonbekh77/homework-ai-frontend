/**
 * SmartCheck maʼlumot turlari.
 * Maydon nomlari backend (FastAPI + Firestore) javoblariga mos: snake_case.
 * Backendda hali yoʻq maydonlar "// web" izohi bilan belgilangan.
 */

export type ID = string;
export type ISODate = string;

export type Role = "teacher" | "student" | "parent"; // backend: teacher | student; parent — web
export type Subject = "Matematika" | "Fizika" | "Ona tili";
export type TeacherPlanId = "free" | "standard" | "pro";
export type StudentPlanId = "free" | "plus";

export interface User {
  id: ID;
  telegram_id?: number;
  telegram_username?: string | null;
  full_name: string;
  role: Role | null;
  avatar_color?: string; // web
}

export interface Teacher extends User {
  role: "teacher";
  school: string; // web
  subjects: Subject[]; // web
  plan: TeacherPlanId; // web
  checks_used: number; // web
  checks_limit: number; // web
  phone?: string;
}

/** backend: ClassResponse */
export interface SchoolClass {
  id: ID;
  name: string;
  subject: Subject;
  teacher_id: ID;
  join_code: string;
  student_count: number;
  grade: number; // web
  avg_score: number; // web, 2–5
  submission_rate: number; // web, 0–1
  trend: number[]; // web, haftalik oʻrtacha
  /** ilovada hisobi bor oʻquvchilar */
  account_count?: number;
}

export type StudentStatus = "excellent" | "steady" | "declining" | "inactive";

export interface Student {
  id: ID;
  full_name: string;
  class_id: ID;
  avatar_color: string;
  avg_score: number;
  streak: number;
  last_active: ISODate;
  last_submission_title: string | null;
  status: StudentStatus;
  trend: number[]; // 12 hafta oʻrtacha baho
  mastery: Record<TopicId, number>; // 0–100
  missed_count: number;
  xp: number;
  /** oʻqituvchi ismi bilan qoʻshgan, hisobi yoʻq */
  manual?: boolean;
}

export type TopicId =
  | "fractions"
  | "percent"
  | "proportion"
  | "equations"
  | "powers"
  | "polynomials"
  | "functions"
  | "triangles";

export interface Topic {
  id: TopicId;
  grade: number;
  name: string;
  subject: Subject;
}

export interface Skill {
  id: ID;
  topic_id: TopicId;
  name: string;
}

export type HomeworkKind = "homework" | "test" | "control" | "dictation";
export type WorkflowStatus =
  | "draft_created"
  | "source_analyzed"
  | "answer_key_approved"
  | "published"
  | "checking"
  | "checked";

/** backend: BookProblem / approved_answer_key.problems[] */
export interface AnswerProblem {
  problem_number: string;
  problem_text: string;
  correct_answer: string;
  solution_steps: string[];
  unreadable_parts: string[];
  confidence: number;
  approved?: boolean; // web
}

export interface AnswerKey {
  image_quality?: "good" | "medium" | "poor";
  problems: AnswerProblem[];
  general_notes?: string;
}

/** backend: homeworks kolleksiyasi */
export interface Homework {
  id: ID;
  class_id: ID | null;
  target_class_name?: string | null;
  teacher_id: ID;
  teacher_name?: string; // web
  title: string;
  description: string | null;
  subject: Subject;
  kind: HomeworkKind; // web
  topic_id?: TopicId; // web
  status: "draft" | "published" | "archived";
  workflow_status: WorkflowStatus;
  approved_answer_key: AnswerKey | null;
  answer_key_approved: boolean;
  max_score: number;
  deadline: ISODate | null;
  allow_resubmission: boolean;
  created_at: ISODate;
  published_at?: ISODate | null;
  submitted_count?: number; // web
  assigned_count?: number; // web
  avg_score?: number | null; // web
}

export type ProblemStatus = "correct" | "incorrect" | "missing" | "uncertain";

export interface ErrorDetail {
  step: string;
  description: string;
  suggestion: string;
}

/** backend: EvaluatedProblem */
export interface EvaluatedProblem {
  problem_number: string;
  expected_answer: string;
  student_answer: string;
  student_steps: string[];
  status: ProblemStatus;
  errors: ErrorDetail[];
  unreadable_parts: string[];
  feedback: string;
  confidence: number;
}

/** backend: submissions kolleksiyasi + HomeworkEvaluationResult */
export interface Submission {
  id: ID;
  homework_id: ID;
  homework_title: string; // web (denormalized)
  student_id: ID;
  student_name: string;
  class_id: ID;
  status: "submitted" | "checking" | "checked" | "needs_review";
  score: number | null; // 2–5
  total_problems: number;
  correct_count: number;
  incorrect_count: number;
  missing_count: number;
  uncertain_count: number;
  problems: EvaluatedProblem[];
  general_feedback: string;
  submitted_at: ISODate;
  late: boolean; // web
  image_seed: number; // web: SVG daftar generatori uchun
  /** haqiqiy daftar sahifalari (bulut rejimi: R2'dan 10 daqiqalik havolalar) */
  page_urls?: string[];
}

/** backend: homework-reviews/uncertain */
export interface UncertainReviewItem {
  id: ID;
  submission_id: ID;
  problem_index: number;
  student_name: string;
  class_name: string;
  homework_title: string;
  problem_number: string;
  ai_read: string;
  expected_answer: string;
  ai_suggestion: "correct" | "incorrect";
  confidence: number;
  crop_seed: number;
}

export type QuestionStatus = "draft" | "approved";
export type Difficulty = 1 | 2 | 3;

/** backend: question-bank/questions */
export interface Question {
  id: ID;
  subject_id: Subject;
  grade: number;
  topic_id: TopicId;
  skill_id: ID;
  text: string; // KaTeX: $...$ boʻlaklari
  answer: string;
  difficulty: Difficulty;
  used_count: number;
  status: QuestionStatus;
  parameters?: Record<string, number>;
}

export interface QuestionVariant {
  original: Question;
  variant: Question;
  changed: string[]; // oʻzgargan raqamlar
}

export interface BackgroundJob {
  id: ID;
  title: string;
  class_name: string;
  kind: "test" | "control";
  done: number;
  total: number;
  eta_minutes: number;
  stage: 0 | 1 | 2 | 3; // Yuklandi → Oʻqilmoqda → Tekshirilmoqda → Tayyor
  started_at: ISODate;
  fast?: boolean;
  /** lokal AI topshirigʻi toʻxtagan boʻlsa (masalan, AI oʻchiq) */
  error?: string | null;
}

export interface JobResultRow {
  student_id: ID;
  student_name: string;
  score: number;
  correct: number;
  total: number;
  uncertain: number;
  /** lokal AI natijasi: savolma-savol (test) yoki masalama-masala (nazorat ishi) */
  detail?: JobResultDetail[];
  /** lokal AI: har sahifada misol/savol raqami joyi (0..1) — rasm ustida ✓/✗ */
  pages?: JobPage[];
  error?: string;
}

export interface JobMark {
  label: string;
  /** [x1, y1, x2, y2] — rasm oʻlchamiga nisbatan 0..1 */
  box: [number, number, number, number];
  /** ✓/✗ qoʻyiladigan nuqta — misol qatorining oxiri (0..1). Boʻlmasa raqam yonida */
  at?: [number, number] | null;
  status: "correct" | "incorrect" | "uncertain" | "missing" | string;
}
export interface JobPage {
  index: number;
  marks: JobMark[];
}

export type JobResultDetail =
  | { question: string; expected: string; answer: string; status: string }
  | EvaluatedProblem;

export interface ActivityItem {
  id: ID;
  text: string;
  at: ISODate;
  kind: "submit" | "checked" | "join" | "review";
}

export interface AttentionStudent {
  student: Student;
  reason: string;
  tone: "ember" | "gold" | "info";
}

export interface TeacherDashboard {
  teacher: Teacher;
  summary_line: string;
  saved_minutes_week: number;
  saved_minutes_prev_week: number;
  kpis: {
    checked: { value: number; trend: number[] };
    avg_score: { value: number; trend: number[] };
    submission_rate: { value: number; trend: number[] };
    to_review: { value: number; trend: number[] };
  };
  jobs: BackgroundJob[];
  attention: AttentionStudent[];
  hardest_topics: { topic: string; topic_id: TopicId; mastery: number }[];
  deadlines: Homework[];
  activity: ActivityItem[];
}

export interface GradebookCell {
  homework_id: ID;
  student_id: ID;
  score: number | null;
  late: boolean;
  missing: boolean;
}

export interface ClassDetail {
  cls: SchoolClass;
  students: Student[];
  homeworks: Homework[];
  gradebook: GradebookCell[];
  heatmap: { student_id: ID; topic_id: TopicId; value: number }[];
  /** boshqa oʻquvchiga birlashtirilganlar (ajratsa boʻladi) */
  merged?: { id: ID; name: string; into: ID }[];
}

export interface StudentProfileData {
  student: Student;
  class_name: string;
  class_avg_mastery: Record<TopicId, number>;
  grade_history: { week: string; score: number }[];
  ai_summary: string;
  weak_topics: TopicId[];
  submissions: Submission[];
}

/** Individual vazifa: "wow" funksiya */
export interface IndividualTaskDraft {
  student_id: ID;
  topic_id: TopicId;
  difficulty: Difficulty;
  count: number;
  questions: Question[];
}

// ---------- Oʻquvchi ----------

export type LevelId = 1 | 2 | 3 | 4 | 5;

export interface BadgeDef {
  id: ID;
  name: string;
  description: string;
  earned: boolean;
  progress: number; // 0–1
  earned_at?: ISODate;
}

export interface StudentTask {
  homework: Homework;
  state: "new" | "checking" | "graded" | "overdue";
  submission?: Submission;
}

export interface StudentHome {
  me: Student & { level: LevelId; level_progress: number; next_level_xp: number; plan: StudentPlanId; freeze_available: boolean };
  main_task: StudentTask | null;
  recent_results: Submission[];
  mistakes_topic: string;
  mistakes_count: number;
  badges: BadgeDef[];
  week_activity: { day: string; minutes: number }[];
  today_minutes: number;
  growth_percent: number;
}

export interface PracticeQuestion {
  id: ID;
  text: string;
  options?: string[];
  answer: string;
  explanation: string;
  topic: string;
}

export interface LeaderboardRow {
  rank: number;
  student_id: ID;
  name: string;
  xp: number;
  me?: boolean;
}

export interface TutorMessage {
  id: ID;
  sender: "user" | "ai";
  text: string;
  board?: string[]; // doskada chiziladigan qadamlar
  image?: boolean;
}

export interface TutorSession {
  id: ID;
  title: string;
  topic: string;
  updated_at: ISODate;
  messages: TutorMessage[];
}

// ---------- Ota-ona ----------

export interface ParentChild {
  student: Student;
  class_name: string;
  weekly: { submitted: number; assigned: number; avg: number; note: string };
  grade_history: { week: string; score: number }[];
  strong_topics: string[];
  weak_topics: string[];
  upcoming: Homework[];
  teacher_messages: { id: ID; from: string; text: string; at: ISODate }[];
  plan: StudentPlanId;
}

// ---------- Bildirishnomalar ----------

export type NotificationKind =
  | "checked"
  | "review"
  | "submitted"
  | "limit"
  | "new_task"
  | "result"
  | "streak"
  | "badge"
  | "report"
  | "overdue";

export interface AppNotification {
  id: ID;
  role: Role;
  kind: NotificationKind;
  title: string;
  body: string;
  at: ISODate;
  read: boolean;
  href: string;
}

// ---------- Tariflar ----------

export interface PaymentRecord {
  id: ID;
  date: ISODate;
  plan: string;
  amount: number;
  method: "Click" | "Payme";
}

export interface SearchItem {
  id: ID;
  kind: "student" | "class" | "homework";
  title: string;
  subtitle: string;
  href: string;
}

// ----- Test blanki (OMR) -----
export type OmrIdMode = "named" | "shared";
export type OmrPaper = "A4" | "A5";
export type OmrPerSheet = 1 | 2 | 4;

/** Doirachali test blanki. Kalit har bir test varianti uchun alohida: "ACDB-…" ("-" = hali kiritilmagan) */
export interface OmrTest {
  id: ID; // QR-kodga yoziladigan qisqa ID
  title: string;
  class_id: ID;
  class_name: string;
  subject: Subject;
  questions: number; // 5–50
  options: number; // 2–5
  variants: number; // 1–4 (1 = variantsiz)
  keys: string[];
  id_mode: OmrIdMode;
  paper: OmrPaper;
  per_sheet: OmrPerSheet;
  shared_copies: number; // umumiy blankda nechta nusxa
  created_at: ISODate;
  updated_at: ISODate;
}

/** Savollardan tuzilgan qogʻoz test */
export interface PaperQuestion {
  text: string;
  answer: string;
  /** boʻlsa — A, B, C, D; boʻlmasa ochiq savol */
  options?: string[];
  correct?: number;
  /** savollar bazasidagi qolip: boshqa sonlar bilan qayta tuzish mumkin */
  src?: { topic: TopicId; idx: number };
}
export interface Paper {
  id: ID;
  /** har variant — savollar roʻyxati */
  variants: PaperQuestion[][];
  header_left: string;
  header_right: string;
  watermark: string;
  with_key: boolean;
}

export type OmrTestInput = Omit<OmrTest, "id" | "class_name" | "created_at" | "updated_at"> & { id?: ID };
