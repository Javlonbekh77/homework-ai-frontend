import { DEMO } from "@/data/demo";

/**
 * Bulut rejimi: VITE_DATA=firebase bo'lsa sayt haqiqiy bazada ishlaydi (Firebase + R2),
 * aks holda — namunaviy (mock) ma'lumotlarda. Kalitlar faqat env'da (.env.local / Vercel).
 */
const env = import.meta.env;

/** haqiqiy baza ulangan (roʻyxatdan oʻtish ishlaydi) */
export const CLOUD_READY = env.VITE_DATA === "firebase";
/** shu seans haqiqiy bazada; demo hisob esa doim namunaviy maʼlumotlarda */
export const CLOUD = CLOUD_READY && !DEMO;
/** lokal emulyator: Telegram'siz sinov kirishi, kalitlarsiz */
export const EMULATOR = env.VITE_FIREBASE_EMULATOR === "1";

export const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY as string | undefined) ?? "demo-key",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: EMULATOR ? "demo-smartcheck" : (env.VITE_FIREBASE_PROJECT_ID as string | undefined),
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

/** app/cloud backend (Render yoki lokal uvicorn) */
export const CLOUD_API = ((env.VITE_CLOUD_API_URL as string | undefined) ?? "http://127.0.0.1:8000").replace(/\/$/, "");
/** Telegram Login Widget uchun bot nomi (@siz) */
export const TELEGRAM_BOT = env.VITE_TELEGRAM_BOT as string | undefined;
