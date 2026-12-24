import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./design/fonts.css";
import "./index.css";
import { App } from "./app/App";
import { aiApiBase } from "./data/api/labOmr";
import "./data/api/aiEndpoint"; // oʻqituvchi kompyuteridagi AI manzilini avtomatik topadi
import { startSession } from "./data/cloud/session";
import { initSync } from "./app/sync";

// ?ai=https://… havolasi qaysi sahifada ochilmasin, darhol eslab qolinadi (nazorat ishi uchun lokal AI)
aiApiBase();
// bulut rejimi (VITE_DATA=firebase): Firebase kirish holatini kuzatish
startSession();
initSync();

// ochilish ekrani: ilova chizilgach, kamida ~1.1 s koʻrinib, yumshoq yoʻqoladi
function hideSplash() {
  const el = document.getElementById("splash");
  if (!el) return;
  const wait = Math.max(0, 1100 - performance.now()); // sahifa ochilganidan beri
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 500);
  }, wait);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
requestAnimationFrame(() => requestAnimationFrame(hideSplash));
