// Asosiy ekranlarning skrinshotlari: 375 va 1440 px, kunduzgi va tungi tema.
// Ishga tushirish: npm run build && npm run preview  (boshqa terminalda)  →  npm run screenshots
// BASE_URL bilan boshqa manzil berish mumkin. Natija: screenshots/<nom>-<kenglik>-<tema>.png
import { mkdir } from "node:fs/promises";
import { launch } from "./browser.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:4173";
const ONLY = process.env.ONLY?.split(",");

/** [fayl nomi, yoʻl, rol] */
const screens = [
  ["welcome", "/welcome", "teacher"],
  ["pricing", "/pricing", "teacher"],
  ["teacher-dashboard", "/teacher", "teacher"],
  ["teacher-class", "/teacher/classes/c-7a?tab=journal", "teacher"],
  ["teacher-assign", "/teacher/assign", "teacher"],
  ["teacher-review", "/teacher/review", "teacher"],
  ["teacher-bank", "/teacher/bank", "teacher"],
  ["student-home", "/student", "student"],
  ["student-tasks", "/student/tasks", "student"],
  ["student-practice", "/student/practice", "student"],
  ["student-profile", "/student/profile", "student"],
  ["student-tutor", "/student/tutor", "student"],
  ["parent", "/parent", "parent"],
].filter(([name]) => !ONLY || ONLY.includes(name));

const widths = [
  [375, 812, true],
  [1440, 900, false],
];

await mkdir(new URL("../screenshots/", import.meta.url), { recursive: true });
const browser = await launch();
for (const [w, h, mobile] of widths) {
  for (const theme of ["light", "dark"]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
      colorScheme: theme,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    for (const [name, path, role] of screens) {
      await page.goto(`${BASE}/welcome`);
      await page.evaluate(
        ([theme, role]) => {
          localStorage.setItem("sc-demo", "587d1c00dbc752bf"); // demo hisob (src/data/demo.ts)
          localStorage.setItem("sc-ui", JSON.stringify({ state: { theme, role, signedIn: true, installDismissed: true }, version: 0 }));
          sessionStorage.clear();
        },
        [theme, role],
      );
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      // Skeletonlar yoʻqolishini va animatsiyalar tugashini kutamiz
      await page.waitForFunction(() => !document.querySelector(".shimmer"), null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const file = `screenshots/${name}-${w}-${theme}.png`;
      await page.screenshot({ path: new URL(`../${file}`, import.meta.url).pathname, fullPage: !mobile });
      console.log("✓", file);
    }
    await ctx.close();
  }
}
await browser.close();
