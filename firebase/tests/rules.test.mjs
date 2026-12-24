// Firestore xavfsizlik qoidalari testlari: `npm test` (emulyatorni o'zi yoqib-o'chiradi)
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { arrayUnion, Bytes, collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";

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
  test("kodsiz sinf ochilmaydi, o'quvchi kodsiz qo'shila olmaydi", async () => {
    await assertFails(setDoc(doc(teacher(), "classes/c2"), { name: "9-A", teacher_id: "t1", student_ids: [] }));
    await assertFails(updateDoc(doc(student("s2"), "classes/c1"), { student_ids: ["s1", "s2"] }));
    await assertFails(updateDoc(doc(teacher(), "classes/c1"), { student_ids: [] }));
    await assertSucceeds(updateDoc(doc(teacher(), "classes/c1"), { name: "8-V" }));
  });
  test("kodni bilgan ochadi, ro'yxatini hech kim ololmaydi", async () => {
    await assertSucceeds(getDoc(doc(student("s2"), "joinCodes/8B-AAAA")));
    await assertFails(getDocs(collection(student("s2"), "joinCodes")));
    await assertFails(getDocs(collection(parent(), "parentCodes")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "joinCodes/8B-AAAA")));
  });
  const open = (db, over = {}, code = {}) => {
    const b = writeBatch(db);
    b.set(doc(db, "classes/c2"), { name: "9-A", subject: "Matematika", grade: 9, teacher_id: "t1", teacher_name: "Dilnoza",
      join_code: "9A-BBBBBB", student_ids: [], students: {}, created_at: "2026-12-25", ...over });
    b.set(doc(db, "joinCodes/9A-BBBBBB"), { class_id: "c2", class_name: "9-A", teacher_name: "Dilnoza", ...code });
    return b.commit();
  };
  test("sinfni faqat o'qituvchi, o'z nomidan ochadi", async () => {
    await assertFails(open(student()));
    await assertFails(open(teacher(), { teacher_id: "t2" }));
    await assertFails(open(teacher(), { student_ids: ["s1"] }));
    await assertFails(open(teacher(), {}, { class_id: "c1" }));
    await assertSucceeds(open(teacher()));
    await assertFails(setDoc(doc(teacher(), "joinCodes/8B-AAAA"), { class_id: "c2", class_name: "9-A", teacher_name: "Dilnoza" }));
  });
  const joinAs = (db, uid, code, who = uid, name = "Bekzod") => {
    const b = writeBatch(db);
    b.set(doc(db, `classes/c1/joins/${uid}`), { code, at: "2026-12-25" });
    b.update(doc(db, "classes/c1"), { student_ids: arrayUnion(who), [`students.${who}`]: name });
    b.update(doc(db, `users/${uid}`), { class_ids: arrayUnion("c1") });
    return b.commit();
  };
  test("o'quvchi to'g'ri kod bilan faqat o'zini qo'shadi", async () => {
    await assertFails(joinAs(student("s2"), "s2", "8B-XXXX"));
    await assertFails(joinAs(student("s2"), "s2", "8B-AAAA", "s9"));
    await assertFails(joinAs(student("s2"), "s2", "8B-AAAA", "s2", "Boshqa ism"));
    await assertFails(joinAs(parent(), "p1", "8B-AAAA", "p1", "Ona"));
    await assertSucceeds(joinAs(student("s2"), "s2", "8B-AAAA"));
    await assertSucceeds(getDocs(collection(student("s2"), "classes/c1/homeworks")));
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

describe("ro'yxatdan o'tish", () => {
  const fresh = (over = {}) => ({ full_name: "Yangi", role: null, class_ids: [], child_ids: [], avatar_color: "#fff", created_at: "2026-12-25", ...over });
  const user = (uid) => env.authenticatedContext(uid).firestore();
  test("faqat o'ziga, rolsiz profil ochadi", async () => {
    await assertFails(setDoc(doc(user("n1"), "users/n1"), fresh({ role: "teacher" })));
    await assertFails(setDoc(doc(user("n1"), "users/n1"), fresh({ child_ids: ["s1"] })));
    await assertFails(setDoc(doc(user("n1"), "users/n2"), fresh()));
    await assertFails(setDoc(doc(user("n1"), "users/n1"), fresh({ full_name: "" })));
    await assertSucceeds(setDoc(doc(user("n1"), "users/n1"), fresh()));
  });
  test("rol bir marta tanlanadi", async () => {
    await setDoc(doc(user("n1"), "users/n1"), fresh());
    await assertFails(updateDoc(doc(user("n1"), "users/n1"), { role: "admin" }));
    await assertSucceeds(updateDoc(doc(user("n1"), "users/n1"), { role: "teacher" }));
    await assertFails(updateDoc(doc(user("n1"), "users/n1"), { role: "parent" }));
  });
  test("o'quvchi o'z ota-ona kodini oladi", async () => {
    const pick = (uid, sid) => {
      const db = user(uid), b = writeBatch(db);
      b.set(doc(db, "parentCodes/ABCD-EFGH"), { student_id: sid });
      b.update(doc(db, `users/${uid}`), { role: "student", parent_code: "ABCD-EFGH" });
      return b.commit();
    };
    await setDoc(doc(user("n1"), "users/n1"), fresh());
    await assertFails(updateDoc(doc(user("n1"), "users/n1"), { role: "student", parent_code: "ABCD-EFGH" }));
    await assertFails(pick("n1", "s1"));
    await assertSucceeds(pick("n1", "n1"));
  });
});

describe("ota-ona", () => {
  test("farzandni faqat to'g'ri kod bilan bog'laydi", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "parentCodes/ABCD-EFGH"), { student_id: "s1" }));
    const me = doc(parent("p2"), "users/p2");
    await assertFails(getDoc(doc(parent("p2"), "users/s1")));
    await assertFails(updateDoc(me, { child_ids: arrayUnion("s1") }));
    await assertFails(updateDoc(me, { child_ids: arrayUnion("s1"), link_code: "XXXX-XXXX" }));
    await assertFails(updateDoc(me, { child_ids: arrayUnion("s9"), link_code: "ABCD-EFGH" }));
    await assertSucceeds(updateDoc(me, { child_ids: arrayUnion("s1"), link_code: "ABCD-EFGH" }));
    await assertSucceeds(getDoc(doc(parent("p2"), "users/s1")));
    await assertSucceeds(getDocs(query(collection(parent("p2"), "classes/c1/submissions"), where("student_id", "==", "s1"))));
  });
});

describe("daftar rasmlari", () => {
  const img = (n = 100, type = "image/webp") => ({ type, data: Bytes.fromUint8Array(new Uint8Array(n)) });
  const send = (page) => {
    const db = student(), b = writeBatch(db);
    b.set(doc(db, "classes/c1/submissions/h1_s1"), sub({ pages: [{ key: "fs:0" }] }));
    b.set(doc(db, "classes/c1/submissions/h1_s1/pages/0"), page);
    return b.commit();
  };
  test("o'quvchi vazifa bilan birga yuklaydi; katta yoki boshqa turdagi fayl o'tmaydi", async () => {
    await assertFails(send(img(930000)));
    await assertFails(send(img(100, "text/html")));
    await assertSucceeds(send(img()));
  });
  test("faqat topshiriqni ko'ra oladiganlar ko'radi, tekshirilgandan keyin almashtirilmaydi", async () => {
    await send(img());
    const p = "classes/c1/submissions/h1_s1/pages/0";
    await assertSucceeds(getDoc(doc(teacher(), p)));
    await assertSucceeds(getDoc(doc(parent(), p)));
    await assertFails(getDoc(doc(student("s2"), p)));
    await assertFails(getDoc(doc(parent("p2"), p)));
    await updateDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), { status: "checked", score: 5 });
    await assertFails(setDoc(doc(student(), p), img()));
  });
});

describe("o'qituvchi yozuvlari", () => {
  const graded = (over = {}) => ({ homework_id: "h1", homework_title: "Kasrlar", student_id: "s1", student_name: "Madina", class_id: "c1", status: "checked", score: 5, problems: [], ...over });
  test("tekshirgan ishini faqat o'z sinfidagi o'quvchiga yozadi", async () => {
    await assertFails(setDoc(doc(teacher("t2"), "classes/c1/submissions/h1_s1"), graded()));
    await assertFails(setDoc(doc(teacher(), "classes/c1/submissions/h1_s2"), graded({ student_id: "s2", student_name: "Bekzod" })));
    await assertFails(setDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), graded({ student_name: "Boshqa" })));
    await assertSucceeds(setDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), graded()));
  });
  test("bir yo'la 30 ta natija va xabar yoziladi", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `k${i}`);
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "classes/c1"),
      { name: "8-B", teacher_id: "t1", student_ids: ids, students: Object.fromEntries(ids.map((x) => [x, "I"])), join_code: "8B-AAAA" }));
    const db = teacher(), b = writeBatch(db);
    b.set(doc(db, "classes/c1/homeworks/j1"), hw);
    for (const x of ids) {
      b.set(doc(db, `classes/c1/submissions/j1_${x}`), graded({ homework_id: "j1", student_id: x, student_name: "I" }));
      b.set(doc(collection(db, `users/${x}/notifications`)), note());
    }
    await assertSucceeds(b.commit());
  });
  const note = (over = {}) => ({ class_id: "c1", role: "student", kind: "result", title: "Natija", body: "5", at: "2026-12-25", read: false, href: "/student/results/x", ...over });
  test("xabarni faqat o'z o'quvchisiga yozadi", async () => {
    await assertSucceeds(setDoc(doc(teacher(), "users/s1/notifications/n9"), note()));
    await assertFails(setDoc(doc(teacher(), "users/s2/notifications/n9"), note()));
    await assertFails(setDoc(doc(teacher("t2"), "users/s1/notifications/n9"), note()));
    await assertFails(setDoc(doc(teacher(), "users/s1/notifications/n8"), note({ href: "https://yomon.example" })));
  });
  test("shaxsiy saqlov faqat egasiniki", async () => {
    await assertSucceeds(setDoc(doc(teacher(), "users/t1/store/tasks"), { json: "{}", at: "x" }));
    await assertFails(getDoc(doc(teacher("t2"), "users/t1/store/tasks")));
    await assertFails(setDoc(doc(student(), "users/t1/store/tasks"), { json: "{}", at: "x" }));
  });
});

describe("o'quvchini qo'shish va birlashtirish", () => {
  const M = "m_ABCDEFGH23", c = (db) => doc(db, "classes/c1");
  const add = (db, id, name = "Ali") => updateDoc(c(db), { student_ids: arrayUnion(id), [`students.${id}`]: name });
  const copy = { ...sub({ student_id: "s1", student_name: "Madina", status: "checked" }), merged_from: M };
  const merge = (db) => updateDoc(c(db), { student_ids: ["s1"], students: { s1: "Madina" }, merged: { [M]: { into: "s1", name: "Ali", homework_ids: [] } } });
  test("faqat o'z sinfiga, faqat hisobsiz o'quvchi qo'shadi", async () => {
    await assertSucceeds(add(teacher(), M));
    await assertSucceeds(updateDoc(c(teacher()), { student_ids: arrayUnion("m_AAAAAAAAAA", "m_BBBBBBBBBB"), "students.m_AAAAAAAAAA": "A", "students.m_BBBBBBBBBB": "B" }));
    await assertFails(add(teacher(), "s2")); // haqiqiy hisob — faqat kod bilan
    await assertFails(add(teacher("t2"), "m_CCCCCCCCCC"));
    await assertFails(add(student("s2"), "m_CCCCCCCCCC"));
    await assertFails(updateDoc(c(teacher()), { student_ids: ["s1"], students: { s1: "Madina" } })); // jimgina o'chirib bo'lmaydi
  });
  test("birlashtiradi: ish ko'chiriladi, asli qoladi, qaytarib ajratsa bo'ladi", async () => {
    await add(teacher(), M);
    await assertFails(setDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), { ...copy, merged_from: "begona" }));
    await assertSucceeds(setDoc(doc(teacher(), "classes/c1/submissions/h1_s1"), copy));
    await assertSucceeds(setDoc(doc(teacher(), "classes/c1/submissions/h1_s1/pages/0"), { type: "image/webp", data: Bytes.fromUint8Array(new Uint8Array(10)) }));
    await assertFails(updateDoc(c(teacher()), { student_ids: ["s1"], students: { s1: "Madina" }, merged: { [M]: { into: "yoq", name: "Ali" } } }));
    await assertSucceeds(merge(teacher()));
    await assertSucceeds(getDoc(doc(student(), "classes/c1/submissions/h1_s1"))); // o'quvchi ko'chirilgan ishni ko'radi
    await assertSucceeds(updateDoc(c(teacher()), { student_ids: ["s1", M], students: { s1: "Madina", [M]: "Ali" }, merged: {} }));
    await assertSucceeds(deleteDoc(doc(teacher(), "classes/c1/submissions/h1_s1/pages/0")));
    await assertSucceeds(deleteDoc(doc(teacher(), "classes/c1/submissions/h1_s1")));
  });
  test("o'quvchining o'z ishi o'chirilmaydi", async () => {
    await setDoc(doc(student(), "classes/c1/submissions/h1_s1"), sub());
    await assertFails(deleteDoc(doc(teacher(), "classes/c1/submissions/h1_s1")));
  });
});
