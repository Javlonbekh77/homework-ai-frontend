import { create } from "zustand";
import type { Role } from "@/data/types";
import { CLOUD, CLOUD_API } from "./config";
import { sdk } from "./sdk";

export interface Session {
  status: "loading" | "out" | "in";
  uid: string | null;
  role: Role | null;
  name: string;
}

export const useSession = create<Session>(() => ({ status: CLOUD ? "loading" : "out", uid: null, role: null, name: "" }));

let started = false;
/** Firebase kirish holatini kuzatadi (sahifa yangilansa ham saqlanadi — IndexedDB). */
export function startSession() {
  if (!CLOUD || started) return;
  started = true;
  void sdk().then(({ auth, authMod, db, fs }) => {
    authMod.onIdTokenChanged(auth, async (u) => {
      if (!u) {
        useSession.setState({ status: "out", uid: null, role: null, name: "" });
        return;
      }
      const tok = await u.getIdTokenResult();
      const snap = await fs.getDoc(fs.doc(db, "users", u.uid)).catch(() => null);
      const name = (snap?.data()?.full_name as string | undefined) ?? "";
      useSession.setState({ status: "in", uid: u.uid, role: (tok.claims.role as Role | undefined) ?? null, name });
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

/** app/cloud backend'ga so'rov (Firebase ID token bilan) */
export async function cloud<T>(path: string, body?: unknown, opts: { auth?: boolean; method?: string } = {}): Promise<T> {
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

/** Faqat lokal emulyatorda: ism bilan kirish */
export async function devLogin(name: string) {
  return finish(await cloud<TokenOut>("/auth/dev", { name }, { auth: false }));
}

/** Telegram Login Widget javobi bilan kirish */
export async function telegramLogin(widget: Record<string, string | number>) {
  return finish(await cloud<TokenOut>("/auth/telegram", { widget }, { auth: false }));
}

/** Rolni bir marta tanlash; token yangilanadi (rol token ichida) */
export async function chooseRole(role: Role) {
  await cloud("/me/role", { role });
  const u = await currentUser();
  await u.getIdToken(true);
  useSession.setState({ role });
}

export async function cloudSignOut() {
  const { auth, authMod } = await sdk();
  await authMod.signOut(auth);
}
