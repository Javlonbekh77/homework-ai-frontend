/**
 * Demo hisob: bitta umumiy login bilan namunaviy maʼlumotlar (oʻqituvchi, oʻquvchi, ota-ona).
 * Kodda parolning oʻzi emas, faqat xeshi turadi. Demo ichida haqiqiy maʼlumot yoʻq —
 * bu tekshiruv tasodifiy kiruvchilar uchun, sirli maʼlumotni himoya qilish uchun emas.
 */
const KEY = "sc-demo";
const LOGIN = "demo";
const SALT = "baac3d7617453f24070d2900cdd77ded";
const HASH = "587d1c00dbc752bfc705173c08b59ad829fdb333e84470da7dad1cf96200781d";
const ROUNDS = 300_000;

function read() {
  try {
    return localStorage.getItem(KEY) === HASH.slice(0, 16);
  } catch {
    return false;
  }
}

/** Sahifa ochilganda bir marta aniqlanadi; kirish va chiqish sahifani qayta yuklaydi. */
export const DEMO = read();

const bytes = (hex: string) => new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)));

async function matches(login: string, password: string) {
  if (login.trim().toLowerCase() !== LOGIN) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.trim()), "PBKDF2", false, ["deriveBits"]);
  const out = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(SALT), iterations: ROUNDS }, key, 256);
  return [...new Uint8Array(out)].map((b) => b.toString(16).padStart(2, "0")).join("") === HASH;
}

/** Toʻgʻri boʻlsa demo ochiladi (sahifa qayta yuklanadi), aks holda false. */
export async function enterDemo(login: string, password: string) {
  if (!(await matches(login, password))) return false;
  localStorage.setItem(KEY, HASH.slice(0, 16));
  window.location.assign("/teacher");
  return true;
}

export function leaveDemo() {
  localStorage.removeItem(KEY);
  window.location.assign("/welcome");
}
