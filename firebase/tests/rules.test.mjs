// Firestore xavfsizlik qoidalari testlari: `npm test` (emulyatorni o'zi yoqib-o'chiradi)
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

let env;
const teacher = (uid = "t1") => env.authenticatedContext(uid, { role: "teacher" }).firestore();
const student = (uid = "s1") => env.authenticatedContext(uid, { role: "student" }).firestore();
const parent = (uid = "p1") => env.authenticatedContext(uid, { role: "parent" }).firestore();

const hw = { class_id: "c1", teacher_id: "t1", title: "Kasrlar", status: "published" };
const sub = (over = {}) => ({
  homework_id: "h1", homework_title: "Kasrlar", student_id: "s1", student_name: "Madina", class_id: "c1",
  status: "submitted", pages: [{ key: "u/s1/2026-12/a.webp" }], submitted_at: "2026-12-23T10:00:00Z", late: false, ...over,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-smartcheck",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});
after(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/t1"), { role: "teacher", full_name: "Dilnoza" });
    await setDoc(doc(db, "users/s1"), { role: "student", full_name: "Madina", class_ids: ["c1"] });
    await setDoc(doc(db, "users/s2"), { role: "student", full_name: "Bekzod", class_ids: [] });
    await setDoc(doc(db, "users/p1"), { role: "parent", full_name: "Ona", child_ids: ["s1"] });
    await setDoc(doc(db, "users/p2"), { role: "parent", full_name: "Begona", child_ids: ["s2"] });
    await setDoc(doc(db, "classes/c1"), { name: "8-B", teacher_id: "t1", student_ids: ["s1"], students: { s1: "Madina" }, join_code: "8B-AAAA" });
    await setDoc(doc(db, "classes/c1/homeworks/h1"), hw);
    await setDoc(doc(db, "classes/c1/homeworks/h1/private/key"), { problems: [{ problem_number: "1", correct_answer: "5/6" }] });
    await setDoc(doc(db, "joinCodes/8B-AAAA"), { class_id: "c1" });
  });
});

describe("foydalanuvchi", () => {
  test("o'zini o'qiydi, boshqani o'qiy olmaydi", async () => {
    await assertSucceeds(getDoc(doc(student(), "users/s1")));
    await assertFails(getDoc(doc(student(), "users/s2")));
  });
  test("rolini yoki sinflarini o'zgartira olmaydi", async () => {
    await assertSucceeds(updateDoc(doc(student(), "users/s1"), { full_name: "Madina A." }));
    await assertFails(updateDoc(doc(student(), "users/s1"), { role: "teacher" }));
    await assertFails(updateDoc(doc(student(), "users/s1"), { class_ids: ["c1", "c9"] }));
  });
  test("tizimga kirmagan hech narsa o'qiy olmaydi", async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "classes/c1")));
  });
});

describe("sinf", () => {
  test("o'qituvchi o'z sinflari ro'yxatini oladi", async () => {
    await assertSucceeds(getDocs(query(collection(teacher(), "classes"), where("teacher_id", "==", "t1"))));
    await assertFails(getDocs(collection(teacher(), "classes")));
  });
  test("sinfni o'quvchi va uning ota-onasi ko'radi, begona ko'rmaydi", async () => {
    await assertSucceeds(getDoc(doc(student(), "classes/c1")));
    await assertSucceeds(getDoc(doc(parent(), "classes/c1")));
    await assertFails(getDoc(doc(student("s2"), "classes/c1")));
    await assertFails(getDoc(doc(parent("p2"), "classes/c1")));
    await assertFails(getDoc(doc(teacher("t2"), "classes/c1")));
  });
  test("sinfni mijoz yarata olmaydi, o'quvchi o'zini qo'sha olmaydi", async () => {
    await assertFails(setDoc(doc(teacher(), "classes/c2"), { name: "9-A", teacher_id: "t1", student_ids: [] }));
    await assertFails(updateDoc(doc(student("s2"), "classes/c1"), { student_ids: ["s1", "s2"] }));
    await assertFails(updateDoc(doc(teacher(), "classes/c1"), { student_ids: [] }));
    await assertSucceeds(updateDoc(doc(teacher(), "classes/c1"), { name: "8-V" }));
  });
  test("qo'shilish kodlari yopiq", async () => {
    await assertFails(getDoc(doc(student("s2"), "joinCodes/8B-AAAA")));
  });
});

describe("vazifa", () => {
  test("sinf a'zolari ko'radi, begona ko'rmaydi", async () => {
    await assertSucceeds(getDocs(collection(student(), "classes/c1/homeworks")));
    await assertSucceeds(getDocs(collection(parent(), "classes/c1/homeworks")));
    await assertFails(getDocs(collection(student("s2"), "classes/c1/homeworks")));
  });
  test("javob kalitini faqat o'qituvchi ko'radi", async () => {
    await assertSucceeds(getDoc(doc(teacher(), "classes/c1/homeworks/h1/private/key")));
    await assertFails(getDoc(doc(student(), "classes/c1/homeworks/h1/private/key")));
    await assertFails(getDoc(doc(parent(), "classes/c1/homeworks/h1/private/key")));
  });
  test("faqat sinf o'qituvchisi vazifa beradi; kalit asosiy hujjatga yozilmaydi", async () => {
    await assertSucceeds(setDoc(doc(teacher(), "classes/c1/homeworks/h2"), { ...hw, title: "Tenglama" }));
    await assertFails(setDoc(doc(teacher("t2"), "classes/c1/homeworks/h3"), { ...hw, teacher_id: "t2" }));
    await assertFails(setDoc(doc(student(), "classes/c1/homeworks/h3"), { ...hw, teacher_id: "s1" }));
    await assertFails(setDoc(doc(teacher(), "classes/c1/homeworks/h4"), { ...hw, approved_answer_key: { problems: [] } }));
  });
});

describe("topshiriq", () => {
  test("o'quvchi o'z nomidan topshiradi", async () => {
    await assertSucceeds(setDoc(doc(student(), "classes/c1/submissions/h1_s1"), sub()));
  });
  test("boshqa nomidan, boshqa ID bilan yoki tayyor baho bilan topshira olmaydi", async () => {
    await assertFails(setDoc(doc(student(), "classes/c1/submissions/h1_s1"), sub({ student_name: "Boshqa" })));
    await assertFails(setDoc(doc(student(), "classes/c1/submissions/h1_s9"), sub()));
    await assertFails(setDoc(doc(student(), "classes/c1/submissions/h1_s1"), sub({ status: "checked" })));
    await assertFails(setDoc(doc(student(), "classes/c1/submissions/h1_s1"), { ...sub(), score: 5 }));
    await assertFails(setDoc(doc(student("s2"), "classes/c1/submissions/h1_s2"), sub({ student_id: "s2", student_name: "Bekzod" })));
    await assertFails(setDoc(doc(student(), "classes/c1/submissions/h9_s1"), sub({ homework_id: "h9" })));
  });
  test("o'qituvchi, o'quvchi va ota-ona ko'radi; sinfdoshi ko'rmaydi", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "classes/c1/submissions/h1_s1"), sub()));
    await assertSucceeds(getDoc(doc(teacher(), "classes/c1/submissions/h1_s1")));
    await assertSucceeds(getDoc(doc(student(), "classes/c1/submissions/h1_s1")));
    await assertSucceeds(getDoc(doc(parent(), "classes/c1/submissions/h1_s1")));
    await assertFails(getDoc(doc(parent("p2"), "classes/c1/submissions/h1_s1")));
    await assertSucceeds(getDocs(collection(teacher(), "classes/c1/submissions")));
    await assertSucceeds(getDocs(query(collection(student(), "classes/c1/submissions"), where("student_id", "==", "s1"))));
    await assertFails(getDocs(collection(student(), "classes/c1/submissions")));
  });
  test("o'quvchi bahoni o'zgartira olmaydi; o'qituvchi tuzata oladi", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "classes/c1/submissions/h1_s1"), sub()));
    await assertFails(updateDoc(doc(student(), "classes/c1/submissions/h1_s1"), { score: 5 }));
    await assertSucceeds(updateDoc(doc(student(), "classes/c1/submissions/h1_s1"), { pages: [] }));
    await assertSucceeds(updateDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), { score: 4, status: "checked" }));
    await assertFails(updateDoc(doc(student(), "classes/c1/submissions/h1_s1"), { pages: [{ key: "x" }] }));
  });
});

describe("AI urinishlari", () => {
  test("o'quvchi qayta topshirganda hisobni faqat o'chira oladi", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "classes/c1/submissions/h1_s1"), { ...sub(), ai_tries: 3, ai_error: "X" }));
    await assertFails(updateDoc(doc(student(), "classes/c1/submissions/h1_s1"), { ai_tries: 0 }));
    await assertSucceeds(updateDoc(doc(student(), "classes/c1/submissions/h1_s1"), { pages: [], ai_tries: deleteField(), ai_error: deleteField() }));
  });
});

describe("bildirishnomalar", () => {
  test("o'zinikini o'qiydi va o'qildi deb belgilaydi, boshqa narsa yo'q", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/s1/notifications/n1"), { title: "Yangi vazifa", read: false }));
    await assertSucceeds(getDocs(collection(student(), "users/s1/notifications")));
    await assertSucceeds(updateDoc(doc(student(), "users/s1/notifications/n1"), { read: true }));
    await assertFails(updateDoc(doc(student(), "users/s1/notifications/n1"), { title: "x" }));
    await assertFails(setDoc(doc(student(), "users/t1/notifications/n2"), { title: "spam" }));
    await assertFails(getDocs(collection(student("s2"), "users/s1/notifications")));
  });
});
