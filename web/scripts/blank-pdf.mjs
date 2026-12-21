// Blank PDF'larini node'da yaratadi (brauzerdagi kod bilan aynan bir xil).
// Ishlatish: node scripts/blank-pdf.mjs <chiqish-papka> '<JSON: [{name, paper, per, blanks:[BlankContent]}]>'
// Har bir PDF ikki marta yaratiladi va baytlari solishtiriladi (determinizm tekshiruvi).
import { build } from "rolldown";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const src = fileURLToPath(new URL("../src/features/omr-sheet/pdf.ts", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "blankpdf-"));
const [outDir, jobsJson] = process.argv.slice(2);
try {
  await build({ input: src, platform: "node", output: { file: join(dir, "pdf.mjs"), format: "esm" }, logLevel: "silent" });
  const { blanksPdf } = await import(join(dir, "pdf.mjs"));
  mkdirSync(outDir, { recursive: true });
  const report = [];
  for (const job of JSON.parse(jobsJson)) {
    const a = await blanksPdf(job.blanks, job.paper, job.per);
    const b = await blanksPdf(job.blanks, job.paper, job.per);
    const ha = createHash("sha256").update(a).digest("hex");
    const hb = createHash("sha256").update(b).digest("hex");
    writeFileSync(join(outDir, `${job.name}.pdf`), a);
    report.push({ name: job.name, bytes: a.length, sha256: ha, deterministic: ha === hb });
  }
  process.stdout.write(JSON.stringify(report));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
