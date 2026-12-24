import { create } from "zustand";
import type { Role } from "@/data/types";
import { queryClient } from "@/app/queryClient";
import { CLOUD, CLOUD_API } from "./config";
import { randomCode } from "./codes";
import { sdk } from "./sdk";

export interface Session {
  status: "loading" | "out" | "in";
  uid: string | null;
  role: Role | null;
  name: string;
}

export const useSession = create<Session>(() => ({ status: CLOUD ? "loading" : "out", uid: null, role: null, name: "" }));

/** Oxirgi profil shu qurilmada: internet uzilganda ham rol yoʻqolib qolmasin */
const CACHE = "sc-profile";
interface Profile { role: Role | null; name: string }
function cached(uid: string): Profile | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) ?? "null") as (Profile & { uid: string }) | null;
    return c?.uid === uid ? { role: c.role, name: c.name } : null;
  } catch {
    return null;
  }
}
function setProfile(uid: string, p: Profile) {
  localStorage.setItem(CACHE, JSON.stringify({ uid, ...p }));
  useSession.setState({ status: "in", uid, ...p });
}

let started = false;
/** Firebase kirish holatini kuzatadi (sahifa yangilansa ham saqlanadi — IndexedDB). */
export function startSession() {
  if (!CLOUD || started) return;
  started = true;
  let last: string | null = null;
  void sdk().then(({ auth, authMod, db, fs }) => {
    authMod.onIdTokenChanged(auth, async (u) => {
      // hisob almashsa oldingi odamning keshdagi maʼlumoti qolmasin
      if (last && last !== (u?.uid ?? null)) queryClient.clear();
      last = u?.uid ?? null;
      if (!u) {
        localStorage.removeItem(CACHE);
        useSession.setState({ status: "out", uid: null, role: null, name: "" });
        return;
      }
      const d = await fs.getDoc(fs.doc(db, "users", u.uid)).then((x) => x.data(), () => undefined);
      if (auth.currentUser?.uid !== u.uid) return;
      if (d) return setProfile(u.uid, { role: (d.role as Role | null) ?? null, name: String(d.full_name ?? "") });
      // profil hali yozilmagan (yangi hisob) yoki internet yoʻq: borini saqlab turamiz
      useSession.setState((prev) => ({ status: "in", uid: u.uid, ...(prev.uid === u.uid ? { role: prev.role, name: prev.name } : (cached(u.uid) ?? { role: null, name: "" })) }));
    });
  });
}

/** Kirgan foydalanuvchi; bo'lmasa xato */
export async function currentUser() {
  const { auth } = await sdk();
  if (!auth.currentUser) await auth.authStateReady();
  const u = auth.currentUser;
  if (!u) throw new Error("Avval tizimga kiring");
  return u;
}

/** app/cloud backend'ga so'rov (hozir faqat Telegram bilan kirish uchun kerak) */
async function cloud<T>(path: string, body?: unknown, opts: { auth?: boolean; method?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.auth !== false) headers.Authorization = `Bearer ${await (await currentUser()).getIdToken()}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${CLOUD_API}/api/cloud${path}`, {
    method: opts.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : `Server xatosi (${res.status})`);
  return data as T;
}

interface TokenOut { token: string; uid: string; role: Role | null; created: boolean }

async function finish(out: TokenOut) {
  const { auth, authMod } = await sdk();
  await authMod.signInWithCustomToken(auth, out.token);
  // onIdTokenChanged holatni yangilaydi; rolni darhol qaytaramiz
  return out.role;
}

const AUTH_ERRORS: Record<string, string> = {
  "auth/email-already-in-use": "Bu email bilan hisob bor. Kirish boʻlimidan kiring.",
  "auth/invalid-email": "Email notoʻgʻri yozilgan",
  "auth/weak-password": "Parol juda oddiy: kamida 8 ta belgi yozing",
  "auth/invalid-credential": "Email yoki parol notoʻgʻri",
  "auth/user-not-found": "Email yoki parol notoʻgʻri",
  "auth/wrong-password": "Email yoki parol notoʻgʻri",
  "auth/user-disabled": "Bu hisob toʻxtatilgan",
  "auth/too-many-requests": "Juda koʻp urinish boʻldi. Birozdan keyin qayta urining.",
  "auth/network-request-failed": "Internet aloqasini tekshiring",
};
const authError = (e: unknown) => {
  const code = (e as { code?: string }).code ?? "";
  return new Error(AUTH_ERRORS[code] ?? (code ? "Kirib boʻlmadi, qayta urinib koʻring" : (e as Error).message));
};

const COLORS = ["#E8572A", "#7B5CC4", "#2F8F6B", "#2E7DB8", "#C2477F", "#B7791F"];

/** Bazadagi profil (rol, ism); birinchi kirishda yaratiladi */
async function openProfile(full_name?: string) {
  const [{ db, fs }, u] = await Promise.all([sdk(), currentUser()]);
  const ref = fs.doc(db, "users", u.uid);
  let d = (await fs.getDoc(ref)).data();
  if (!d) {
    d = {
      full_name: (full_name || "Foydalanuvchi").slice(0, 60), role: null, class_ids: [], child_ids: [],
      avatar_color: COLORS[Math.floor(Math.random() * COLORS.length)], created_at: new Date().toISOString(),
    };
    await fs.setDoc(ref, d);
  }
  const p: Profile = { role: (d.role as Role | null) ?? null, name: String(d.full_name ?? "") };
  setProfile(u.uid, p);
  return p.role;
}

export async function registerEmail(name: string, email: string, password: string) {
  const { auth, authMod } = await sdk();
  try {
    await authMod.createUserWithEmailAndPassword(auth, email.trim(), password);
  } catch (e) {
    throw authError(e);
  }
  return openProfile(name.trim());
}

export async function loginEmail(email: string, password: string) {
  const { auth, authMod } = await sdk();
  try {
    await authMod.signInWithEmailAndPassword(auth, email.trim(), password);
  } catch (e) {
    throw authError(e);
  }
  return openProfile();
}

export async function resetPassword(email: string) {
  const { auth, authMod } = await sdk();
  try {
    await authMod.sendPasswordResetEmail(auth, email.trim());
  } catch (e) {
    // hisob bor-yoʻqligini oshkor qilmaymiz
    if ((e as { code?: string }).code !== "auth/user-not-found") throw authError(e);
  }
}

/** Telegram Login Widget javobi bilan kirish */
export async function telegramLogin(widget: Record<string, string | number>) {
  return finish(await cloud<TokenOut>("/auth/telegram", { widget }, { auth: false }));
}

/** Rol bir marta tanlanadi (qoidalar oʻzgartirishga yoʻl qoʻymaydi); oʻquvchi ota-ona kodini ham oladi */
export async function chooseRole(role: Role) {
  await openProfile(); // roʻyxatdan oʻtishda internet uzilib, profil yozilmay qolgan boʻlishi mumkin
  const { uid, role: now, name } = useSession.getState();
  if (now === role) return;
  if (now) throw new Error("Rol allaqachon tanlangan");
  const { db, fs } = await sdk();
  const b = fs.writeBatch(db);
  const patch: { role: Role; parent_code?: string } = { role };
  if (role === "student") {
    patch.parent_code = `${randomCode(4)}-${randomCode(4)}`;
    b.set(fs.doc(db, "parentCodes", patch.parent_code), { student_id: uid });
  }
  b.update(fs.doc(db, "users", uid!), patch);
  await b.commit();
  setProfile(uid!, { role, name });
}

export async function cloudSignOut() {
  const { auth, authMod } = await sdk();
  await authMod.signOut(auth);
}
