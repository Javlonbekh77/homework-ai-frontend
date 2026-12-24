import type { OmrTest, OmrTestInput, Paper,
  AnswerProblem,
  AppNotification,
  BackgroundJob,
  BadgeDef,
  ClassDetail,
  Difficulty,
  Homework,
  HomeworkKind,
  ID,
  IndividualTaskDraft,
  JobResultRow,
  LeaderboardRow,
  ParentChild,
  PaymentRecord,
  PracticeQuestion,
  Question,
  QuestionStatus,
  QuestionVariant,
  Role,
  SchoolClass,
  SearchItem,
  Skill,
  Student,
  StudentHome,
  StudentProfileData,
  StudentTask,
  Subject,
  Submission,
  TeacherDashboard,
  Teacher,
  Topic,
  TopicId,
  TutorMessage,
  TutorSession,
  UncertainReviewItem,
  User,
} from "../types";

export interface QuestionFilters {
  subject_id?: Subject;
  grade?: number;
  topic_id?: TopicId;
  skill_id?: ID;
  status?: QuestionStatus;
  difficulty?: Difficulty;
  q?: string;
}

export interface PublishInput {
  kind: HomeworkKind;
  title: string;
  description: string;
  subject: Subject;
  topic_id?: TopicId;
  class_ids: ID[];
  student_ids: ID[];
  deadline: string;
  problems: AnswerProblem[];
  variants: boolean;
}

export interface CheckJobInput {
  kind: "test" | "control";
  class_id: ID;
  title: string;
  files_by_student: Record<ID, number>;
  /** test: {"1": "A"}; nazorat ishi: [{problem_number, correct_answer}] */
  answer_key?: Record<string, string> | { problem_number: string; correct_answer: string }[];
  /** haqiqiy rasmlar (boʻlsa — lokal AI tekshiradi, boʻlmasa namunaviy natija) */
  files?: Record<ID, File[]>;
  question_count?: number;
  /** variantli test: oʻquvchining oʻz varianti kaliti */
  keys_by_student?: Record<ID, NonNullable<CheckJobInput["answer_key"]>>;
}

/**
 * Ekranlar maʼlumotni faqat shu interfeys orqali oladi.
 * mockApi.ts — hozirgi namunaviy amalga oshirish; httpApi.ts — backend ulanganda.
 */
export interface Api {
  // auth
  signIn(method: "telegram" | "phone", role: Role): Promise<User>;

  // oʻqituvchi
  getMe(): Promise<Teacher>;
  getTeacherDashboard(): Promise<TeacherDashboard>;
  getClasses(): Promise<SchoolClass[]>;
  createClass(input: { name: string; subject: Subject; grade: number }): Promise<SchoolClass>;
  getClassDetail(id: ID): Promise<ClassDetail>;
  getClassAiSummary(id: ID): Promise<string>;
  getStudentProfile(id: ID): Promise<StudentProfileData>;
  getSubmission(id: ID): Promise<Submission>;
  updateSubmissionScore(id: ID, score: number): Promise<Submission>;
  draftIndividualTask(studentId: ID, topicId: TopicId, difficulty: Difficulty, count: number): Promise<IndividualTaskDraft>;
  replaceQuestion(topicId: TopicId, difficulty: Difficulty, exclude: ID[]): Promise<Question>;
  sendIndividualTask(draft: IndividualTaskDraft, deadline: string): Promise<{ ok: true }>;
  getClassStudents(classId: ID): Promise<Student[]>;
  /** hisobi yoʻq oʻquvchilarni ismi bilan qoʻshish */
  addStudents(classId: ID, names: string[]): Promise<void>;
  /** drop chiqariladi, ishlari va baholari keep ga oʻtadi; hech narsa oʻchmaydi */
  mergeStudents(classId: ID, keep: ID, drop: ID): Promise<void>;
  splitStudent(classId: ID, dropped: ID): Promise<void>;

  // vazifa berish
  /** files: haqiqiy sahifalar (lokal AI oʻqiydi); boʻsh boʻlsa namunaviy misollar */
  /** instruction: qaysi misollar kerak ("3, 5, 7–10") */
  analyzeSource(files: File[], topicId?: TopicId, instruction?: string): Promise<AnswerProblem[]>;
  publishHomework(input: PublishInput): Promise<{ homework: Homework; recipients: number; class_names: string[] }>;
  startCheckJob(input: CheckJobInput): Promise<BackgroundJob>;
  getJob(id: ID): Promise<BackgroundJob>;
  getJobs(): Promise<BackgroundJob[]>;
  fastCheck(id: ID): Promise<BackgroundJob>;
  getJobResults(id: ID): Promise<JobResultRow[]>;

  // navbat
  getReviewQueue(): Promise<UncertainReviewItem[]>;
  reviewItem(id: ID, decision: "correct" | "incorrect"): Promise<{ remaining: number }>;
  undoReview(item: UncertainReviewItem): Promise<void>;

  // savollar bazasi
  getTopics(grade?: number): Promise<Topic[]>;
  getSkills(topicId: TopicId): Promise<Skill[]>;
  getQuestions(filters: QuestionFilters): Promise<Question[]>;
  generateVariant(questionId: ID): Promise<QuestionVariant>;
  generateQuestions(topicId: TopicId, count: number, difficulty: Difficulty): Promise<Question[]>;
  saveQuestions(questions: Question[]): Promise<{ ok: true }>;
  updateQuestionStatus(id: ID, status: QuestionStatus): Promise<Question>;

  // profil va tarif
  getPayments(): Promise<PaymentRecord[]>;
  pay(plan: string, method: "Click" | "Payme"): Promise<{ ok: true }>;
  search(q: string): Promise<SearchItem[]>;

  // oʻquvchi
  getStudentHome(): Promise<StudentHome>;
  getStudentTasks(): Promise<StudentTask[]>;
  getStudentTask(id: ID): Promise<StudentTask>;
  submitTask(id: ID, payload: { pages?: number; files?: File[]; answers?: Record<string, string> }): Promise<Submission>;
  getResult(id: ID): Promise<Submission>;
  getPractice(mode: "mistakes" | "random" | "exam"): Promise<PracticeQuestion[]>;
  getBadges(): Promise<BadgeDef[]>;
  getLeaderboard(): Promise<LeaderboardRow[]>;
  getTutorSessions(): Promise<TutorSession[]>;
  sendTutorMessage(sessionId: ID | null, text: string): Promise<{ session_id: ID; reply: TutorMessage }>;

  // ota-ona
  getParentChildren(): Promise<ParentChild[]>;
  linkChild(code: string): Promise<{ ok: true }>;
  /** o'quvchining ota-onasi uchun bog'lash kodi */
  getParentCode(): Promise<string>;

  // sinfga qo'shilish (o'quvchi)
  lookupClass(code: string): Promise<{ class_id: ID; class_name: string; teacher_name: string }>;
  joinClass(code: string): Promise<{ class_id: ID; class_name: string; teacher_name: string }>;

  // bildirishnomalar
  getNotifications(role: Role): Promise<AppNotification[]>;
  markNotificationRead(id: ID): Promise<void>;
  markAllNotificationsRead(role: Role): Promise<void>;

  // test blanklari (OMR)
  getOmrTests(): Promise<OmrTest[]>;
  getOmrTest(id: ID): Promise<OmrTest>;
  saveOmrTest(input: OmrTestInput): Promise<OmrTest>;
  deleteOmrTest(id: ID): Promise<void>;

  // savollardan tuzilgan qogʻoz testlar
  getPaper(id: ID): Promise<Paper>;
  savePaper(p: Paper): Promise<Paper>;
  deletePaper(id: ID): Promise<void>;
}
