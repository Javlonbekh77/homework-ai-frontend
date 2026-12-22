/**
 * Lokal AI manzilini avtomatik topish.
 *
 * Oʻqituvchi kompyuteridagi "SmartCheck AI" ilovasi har ishga tushganda yangi internet manzil (tunnel) oladi
 * va uni GitHub'dagi `ai-endpoint` branch'iga `ai.json` qilib yozadi: {"url": "https://…", "updated": "…"}.
 * Sayt (Vercel) ochilganda shu fayldan manzilni oʻqiydi — telefonda ham, boshqa odamda ham havolasiz ishlaydi.
 * Faylga faqat repo egasi yoza oladi, shuning uchun manzilni begona almashtira olmaydi.
 *
 * Mahalliy ishlab chiqishda (localhost) va `?ai=off` bilan oʻchiq: u yerda /api → localhost:8000.
 */
import { AI_KEY } from "./labOmr";

const REGISTRY =
  (import.meta.env.VITE_AI_REGISTRY as string | undefined) ??
  "https://api.github.com/repos/Javlonbekh77/homework-ai-frontend/contents/ai.json?ref=ai-endpoint";
const AUTO_KEY = "smartcheck.aiAuto";
const MIN_GAP = 15_000; // GitHub: 60 soʻrov/soat bitta IP uchun — tez-tez soʻramaymiz

let lastAt = 0;
let inflight: Promise<boolean> | null = null;

function enabled(): boolean {
  try {
    const p = new URLSearchParams(window.location.search).get("ai");
    if (p === "off") localStorage.setItem(AUTO_KEY, "off");
    else if (p === "auto") localStorage.removeItem(AUTO_KEY);
    if (localStorage.getItem(AUTO_KEY) === "off") return false;
    return !/^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  } catch {
    return false;
  }
}

/** Manzilni registry'dan yangilaydi. `true` — manzil oʻzgardi (soʻrovni qayta yuborish mumkin). */
export function discoverAi(force = false): Promise<boolean> {
  if (!enabled()) return Promise.resolve(false);
  if (inflight) return inflight;
  if (lastAt && Date.now() - lastAt < MIN_GAP) return Promise.resolve(false);
  lastAt = Date.now();
  inflight = (async () => {
    try {
      const url = force ? `${REGISTRY}&t=${Date.now()}` : REGISTRY;
      const res = await fetch(url, { headers: { Accept: "application/vnd.github.raw+json" }, cache: "no-store" });
      if (!res.ok) return false;
      const data = (await res.json()) as { url?: string | null };
      const next = data.url && /^https:\/\/[a-z0-9.-]+\/?$/i.test(data.url) ? `${data.url.replace(/\/$/, "")}/api` : null;
      const prev = localStorage.getItem(AI_KEY);
      if (!next || next === prev) return false;
      localStorage.setItem(AI_KEY, next);
      return true;
    } catch {
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Sayt ochilganda bir marta: birinchi AI soʻrovlari shuni kutadi (koʻpi bilan 4 soniya) */
export const aiReady: Promise<unknown> = Promise.race([discoverAi(), new Promise((r) => setTimeout(r, 4000))]);
