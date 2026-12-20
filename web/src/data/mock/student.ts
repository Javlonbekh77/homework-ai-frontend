import type { BadgeDef, LeaderboardRow, PracticeQuestion, TutorSession } from "../types";
import { DAY, iso, madina, students } from "./people";

export const LEVELS = [
  { id: 1, name: "Uchqun", xp: 0 },
  { id: 2, name: "Alanga", xp: 300 },
  { id: 3, name: "Gulxan", xp: 900 },
  { id: 4, name: "Mashʼal", xp: 1600 },
  { id: 5, name: "Quyosh", xp: 2600 },
] as const;

export const XP_RULES = { submit: 20, excellent: 10, practice: 2, streakDay: 5 };

export const badges: BadgeDef[] = [
  { id: "streak5", name: "5 ta vazifa ketma-ket", description: "5 ta vazifani ketma-ket oʻz vaqtida topshiring", earned: true, progress: 1, earned_at: iso(-20 * DAY) },
  { id: "earlybird", name: "Erta qush", description: "Vazifani muddatdan bir kun oldin topshiring", earned: true, progress: 1, earned_at: iso(-DAY) },
  { id: "first", name: "Birinchi qadam", description: "Birinchi vazifangizni topshiring", earned: true, progress: 1, earned_at: iso(-80 * DAY) },
  { id: "perfect", name: "Mukammal", description: "Vazifadan 5 baho oling", earned: true, progress: 1, earned_at: iso(-12 * DAY) },
  { id: "equations", name: "Tenglama ustasi", description: "Tenglamalar mavzusini 90% oʻzlashtiring", earned: true, progress: 1, earned_at: iso(-30 * DAY) },
  { id: "tutor", name: "Savolchi", description: "Repetitorga 10 ta savol bering", earned: true, progress: 1, earned_at: iso(-15 * DAY) },
  { id: "comeback", name: "Qaytish", description: "Past bahodan keyin 5 oling", earned: true, progress: 1, earned_at: iso(-40 * DAY) },
  { id: "fractions", name: "Kasrlar ustasi", description: "Kasrlar mavzusini 85% oʻzlashtiring", earned: false, progress: 0.64 },
  { id: "fearless", name: "Xatolardan qoʻrqmas", description: "10 ta xatoni tuzating", earned: false, progress: 0.6 },
  { id: "practice100", name: "Nishonga", description: "100 ta mashq savoliga javob bering", earned: false, progress: 0.72 },
  { id: "speed", name: "Chaqmoq", description: "Imtihon testini 15 daqiqada tugating", earned: false, progress: 0.3 },
  { id: "marathon", name: "30 kunlik olov", description: "30 kunlik streak", earned: false, progress: 0.4 },
  { id: "geometry", name: "Geometr", description: "Uchburchaklar mavzusini 85% oʻzlashtiring", earned: false, progress: 0.79 },
  { id: "percent", name: "Foiz biluvchi", description: "Foizlar boʻyicha 20 ta savolga toʻgʻri javob bering", earned: false, progress: 0.85 },
];

export const weekActivity = [
  { day: "Du", minutes: 18 },
  { day: "Se", minutes: 12 },
  { day: "Ch", minutes: 22 },
  { day: "Pa", minutes: 9 },
  { day: "Ju", minutes: 16 },
  { day: "Sh", minutes: 25 },
  { day: "Ya", minutes: 11 },
];

export const leaderboard: LeaderboardRow[] = (() => {
  const cls = students.filter((s) => s.class_id === madina.class_id).sort((a, b) => b.xp - a.xp);
  const rows = cls.map((s, i) => ({ rank: i + 1, student_id: s.id, name: s.full_name, xp: s.xp, me: s.id === madina.id }));
  return rows;
})();

export const practiceBank: Record<"mistakes" | "random" | "exam", PracticeQuestion[]> = {
  mistakes: [
    { id: "pm1", text: "Hisoblang: $\\frac{2}{3} + \\frac{1}{4}$", options: ["$\\frac{3}{7}$", "$\\frac{11}{12}$", "$\\frac{3}{12}$", "$\\frac{5}{6}$"], answer: "$\\frac{11}{12}$", explanation: "Umumiy maxraj 12: $\\frac{8}{12} + \\frac{3}{12} = \\frac{11}{12}$. Maxrajlar qoʻshilmaydi!", topic: "Kasrlar" },
    { id: "pm2", text: "Hisoblang: $\\frac{5}{6} - \\frac{1}{4}$", options: ["$\\frac{4}{2}$", "$\\frac{7}{12}$", "$\\frac{1}{2}$", "$\\frac{2}{3}$"], answer: "$\\frac{7}{12}$", explanation: "$\\frac{10}{12} - \\frac{3}{12} = \\frac{7}{12}$.", topic: "Kasrlar" },
    { id: "pm3", text: "Hisoblang: $\\frac{3}{5} + \\frac{1}{10}$", options: ["$\\frac{4}{15}$", "$\\frac{7}{10}$", "$\\frac{4}{10}$", "$\\frac{3}{4}$"], answer: "$\\frac{7}{10}$", explanation: "$\\frac{6}{10} + \\frac{1}{10} = \\frac{7}{10}$.", topic: "Kasrlar" },
    { id: "pm4", text: "$x^{5} \\cdot x^{3}$ ni soddalashtiring", options: ["$x^{15}$", "$x^{8}$", "$x^{2}$", "$2x^{8}$"], answer: "$x^{8}$", explanation: "Asoslar bir xil boʻlsa, koʻrsatkichlar qoʻshiladi: $5 + 3 = 8$.", topic: "Darajalar" },
    { id: "pm5", text: "Hisoblang: $1\\frac{1}{2} + \\frac{2}{3}$", options: ["$2\\frac{1}{6}$", "$1\\frac{3}{5}$", "$2\\frac{1}{3}$", "$1\\frac{5}{6}$"], answer: "$2\\frac{1}{6}$", explanation: "$\\frac{3}{2} + \\frac{2}{3} = \\frac{9}{6} + \\frac{4}{6} = \\frac{13}{6} = 2\\frac{1}{6}$.", topic: "Kasrlar" },
  ],
  random: [
    { id: "pr1", text: "240 ning 15% ini toping", options: ["24", "36", "30", "16"], answer: "36", explanation: "$240 \\cdot 0{,}15 = 36$.", topic: "Foizlar" },
    { id: "pr2", text: "Tenglamani yeching: $3x - 5 = 16$", options: ["$x = 7$", "$x = 3$", "$x = 11$", "$x = 5$"], answer: "$x = 7$", explanation: "$3x = 21$, demak $x = 7$.", topic: "Tenglamalar" },
    { id: "pr3", text: "$\\frac{4}{x} = \\frac{12}{9}$ boʻlsa, $x$ ni toping", options: ["3", "4", "6", "27"], answer: "3", explanation: "Proporsiya xossasi: $12x = 36$, $x = 3$.", topic: "Proporsiya" },
    { id: "pr4", text: "Katetlari 6 va 8 boʻlgan uchburchak gipotenuzasi", options: ["10", "14", "12", "9"], answer: "10", explanation: "$\\sqrt{36 + 64} = \\sqrt{100} = 10$.", topic: "Uchburchaklar" },
    { id: "pr5", text: "$(x + 3)^2$ ni oching", options: ["$x^2 + 9$", "$x^2 + 6x + 9$", "$x^2 + 3x + 9$", "$2x + 6$"], answer: "$x^2 + 6x + 9$", explanation: "$(a + b)^2 = a^2 + 2ab + b^2$.", topic: "Koʻphadlar" },
    { id: "pr6", text: "$y = 2x + 3$ uchun $x = 4$ da $y$ = ?", options: ["8", "11", "14", "9"], answer: "11", explanation: "$2 \\cdot 4 + 3 = 11$.", topic: "Funksiyalar" },
  ],
  exam: [],
};
practiceBank.exam = Array.from({ length: 20 }, (_, i) => {
  const src = [...practiceBank.random, ...practiceBank.mistakes][i % 11];
  return { ...src, id: `pe${i + 1}` };
});

export const tutorSessions: TutorSession[] = [
  {
    id: "ts-1",
    title: "Kasrlarni qoʻshish",
    topic: "Kasrlar",
    updated_at: iso(-2 * 3_600_000),
    messages: [
      { id: "m1", sender: "user", text: "2/3 + 1/5 ni qanday qoʻshaman? Men 3/8 chiqardim, ustoz xato dedi." },
      { id: "m2", sender: "ai", text: "Yaxshi savol! Keling, birga koʻramiz. Siz 3/8 ni qanday hosil qildingiz — suratlarni va maxrajlarni alohida qoʻshdingizmi?" },
      { id: "m3", sender: "user", text: "Ha, 2+1=3 va 3+5=8." },
      { id: "m4", sender: "ai", text: "Tushundim. Bir savol: agar pitsaning 1/2 qismi va yana 1/2 qismini olsangiz, qancha boʻladi? Sizning usulingiz boʻyicha nima chiqadi?" },
      { id: "m5", sender: "user", text: "Mening usulim boʻyicha 2/4… lekin aslida butun pitsa. Demak usul xato!" },
      {
        id: "m6",
        sender: "ai",
        text: "Aynan! Kasrlarni qoʻshishdan oldin boʻlaklar bir xil oʻlchamda boʻlishi kerak — yaʼni umumiy maxraj. 3 va 5 uchun eng kichik umumiy maxraj nechchi deb oʻylaysiz? Doskada koʻrsataman.",
        board: ["\\frac{2}{3} + \\frac{1}{5}", "= \\frac{2 \\cdot 5}{15} + \\frac{1 \\cdot 3}{15}", "= \\frac{10}{15} + \\frac{3}{15}", "= \\frac{13}{15}"],
      },
    ],
  },
  {
    id: "ts-2",
    title: "Bu misolda qayerda xato qildim?",
    topic: "Tenglamalar",
    updated_at: iso(-DAY - 3_600_000),
    messages: [
      { id: "m1", sender: "user", text: "3(x − 2) = 2x + 1 ni yechdim, x = 3 chiqdi. Qayerda xato?", image: true },
      { id: "m2", sender: "ai", text: "Rasmda birinchi qatoringiz: 3x − 2 = 2x + 1. Qavsni ochganda 3 qaysi sonlarga koʻpaytiriladi?" },
      { id: "m3", sender: "user", text: "Faqat x ga… yoʻq, 2 ga ham! 3x − 6 boʻladi." },
      { id: "m4", sender: "ai", text: "Toʻppa-toʻgʻri! Endi davom eting: 3x − 6 = 2x + 1. Keyingi qadam nima boʻladi?" },
      { id: "m5", sender: "user", text: "x = 7!" },
      { id: "m6", sender: "ai", text: "Barakalla! Tekshirib koʻramiz: 3(7 − 2) = 15 va 2·7 + 1 = 15. Toʻgʻri. Siz xatoni oʻzingiz topdingiz 🎉" },
    ],
  },
  {
    id: "ts-3",
    title: "Foizni qanday hisoblayman?",
    topic: "Foizlar",
    updated_at: iso(-4 * DAY),
    messages: [
      { id: "m1", sender: "user", text: "120 ning 25% i qancha?" },
      { id: "m2", sender: "ai", text: "Keling, oʻzingiz topasiz. 25% — bu sonning qanday qismi? 100% butun boʻlsa, 25% necha marta kichik?" },
      { id: "m3", sender: "user", text: "4 marta. Demak 120 : 4 = 30." },
      { id: "m4", sender: "ai", text: "Ajoyib! Siz foizni kasr sifatida koʻrdingiz: 25% = 1/4. Bu usul 10%, 20%, 50% uchun ham qulay." },
    ],
  },
];

export const tutorSuggestions = ["Kasrlarni qanday qoʻshaman?", "Bu misolda qayerda xato qildim?", "Pifagor teoremasini tushuntiring", "Imtihonga qanday tayyorlanay?"];

export const tutorReplies = [
  "Yaxshi savol! Javobni darhol aytmayman — birga yechamiz. Masalaning shartida nima berilgan va nima topish kerak?",
  "Zoʻr, toʻgʻri yoʻldasiz. Endi keyingi qadamni oʻzingiz qilib koʻring: qaysi amalni bajarasiz?",
  "Deyarli! Bir narsaga eʼtibor bering: belgilar. Qavsni ochganda minus nima qiladi?",
];

export const voiceSubtitles = [
  "Salom, Madina! Bugun nima ustida ishlaymiz?",
  "Kasrlarni qoʻshish — zoʻr tanlov.",
  "Ayting-chi, 1/2 va 1/3 uchun umumiy maxraj nechchi?",
  "Barakalla, 6! Endi suratlarni qanday oʻzgartiramiz?",
];

export const parentData = {
  teacherMessages: [
    { id: "tm1", from: "Dilnoza Karimova", text: "Madina kasrlar mavzusida yaxshi oʻsish koʻrsatdi. Uyda 10 daqiqa mashq qilishini ragʻbatlantiring.", at: iso(-3 * DAY) },
  ],
};
