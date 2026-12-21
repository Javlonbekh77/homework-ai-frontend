// layout.ts natijasini JSON qilib chiqaradi: backend testi uni Python versiyasi bilan solishtiradi.
// Ishlatish: node scripts/layout-dump.mjs '[[1,20,4,2,1], ...]'
import { build } from "rolldown";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const src = fileURLToPath(new URL("../src/features/omr-sheet/", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "layout-"));
try {
  const out = {};
  for (const name of ["layout", "aruco"]) {
    await build({ input: join(src, `${name}.ts`), output: { file: join(dir, `${name}.mjs`), format: "esm" }, logLevel: "silent" });
  }
  const L = await import(join(dir, "layout.mjs"));
  const A = await import(join(dir, "aruco.mjs"));
  const cases = JSON.parse(process.argv[2] ?? "[[1,20,4,0,0]]");
  out.layouts = cases.map(([v, q, o, variant, id]) => {
    try { return L.sheetLayout(v, q, o, variant, id); } catch (e) { return { error: String(e.message) }; }
  });
  out.aruco = A.ARUCO_BITS;
  process.stdout.write(JSON.stringify(out));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
