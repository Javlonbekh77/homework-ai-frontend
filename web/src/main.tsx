import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./design/fonts.css";
import "./index.css";
import { App } from "./app/App";
import { aiApiBase } from "./data/api/labOmr";
import "./data/api/aiEndpoint"; // oʻqituvchi kompyuteridagi AI manzilini avtomatik topadi

// ?ai=https://… havolasi qaysi sahifada ochilmasin, darhol eslab qolinadi (nazorat ishi uchun lokal AI)
aiApiBase();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
