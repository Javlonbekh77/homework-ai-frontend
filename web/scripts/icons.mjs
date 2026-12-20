// PWA ikonkalarini favicon.svg asosida yaratadi: node scripts/icons.mjs
import { launch } from "./browser.mjs";
import { readFile, mkdir } from "node:fs/promises";

const svg = await readFile(new URL("../public/favicon.svg", import.meta.url), "utf8");
const inner = svg.replace(/<rect[^>]*\/>/, ""); // fon toʻrtburchagini olib tashlaymiz
await mkdir(new URL("../public/icons/", import.meta.url), { recursive: true });

const browser = await launch();
const page = await browser.newPage();
const shots = [
  { file: "icons/icon-192.png", size: 192, maskable: false },
  { file: "icons/icon-512.png", size: 512, maskable: false },
  { file: "icons/icon-maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180, maskable: true },
];
for (const s of shots) {
  // maskable: xavfsiz zona uchun 20% chekka, toʻliq krem fon
  const pad = s.maskable ? s.size * 0.2 : 0;
  const html = `<html><body style="margin:0;background:${s.maskable ? "#FFF8EE" : "transparent"}">
    <div style="width:${s.size}px;height:${s.size}px;display:grid;place-items:center;${s.maskable ? "" : "border-radius:23%;background:#FFF8EE;overflow:hidden"}">
      <div style="width:${s.size - pad * 2}px;height:${s.size - pad * 2}px">${inner.replace("<svg ", '<svg width="100%" height="100%" ')}</div>
    </div></body></html>`;
  await page.setViewportSize({ width: s.size, height: s.size });
  await page.setContent(html);
  await page.screenshot({ path: new URL(`../public/${s.file}`, import.meta.url).pathname, omitBackground: !s.maskable });
  console.log("✓", s.file);
}
await browser.close();
