// Shriftlarni @fontsource dan public/fonts ga koʻchiradi va src/design/fonts.css ni yozadi.
// Doimiy nomlar kerak: index.html ularni <link rel="preload"> bilan oldindan yuklaydi (CLS boʻlmasligi uchun).
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const faces = [
  ["unbounded", "Unbounded", [600, 700]],
  ["onest", "Onest", [400, 500, 600]],
];
const root = new URL("../", import.meta.url);
await mkdir(new URL("public/fonts/", root), { recursive: true });
let css = "/* scripts/fonts.mjs tomonidan yaratilgan — qoʻlda tahrirlamang */\n";
for (const [pkg, family, weights] of faces) {
  for (const subset of ["latin", "latin-ext"]) {
    for (const w of weights) {
      const file = `${pkg}-${subset}-${w}-normal.woff2`;
      await copyFile(new URL(`node_modules/@fontsource/${pkg}/files/${file}`, root), new URL(`public/fonts/${file}`, root));
      const src = await readFile(new URL(`node_modules/@fontsource/${pkg}/${subset}-${w}.css`, root), "utf8");
      const range = src.match(/unicode-range:[^;]+;/)?.[0] ?? "";
      css += `@font-face{font-family:'${family}';font-style:normal;font-weight:${w};font-display:swap;src:url(/fonts/${file}) format('woff2');${range}}\n`;
    }
  }
}
await writeFile(new URL("src/design/fonts.css", root), css);
console.log("✓ fonts.css");
