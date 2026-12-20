// Playwright brauzeri: PW_CHROMIUM yoki keshdagi chromium ishlatiladi (yangisini yuklamaslik uchun)
import { chromium } from "playwright";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function cachedShell() {
  const root = join(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(root)) return undefined;
  for (const dir of readdirSync(root).filter((d) => d.startsWith("chromium_headless_shell-")).sort().reverse()) {
    for (const sub of readdirSync(join(root, dir))) {
      const exe = join(root, dir, sub, "chrome-headless-shell");
      if (existsSync(exe)) return exe;
    }
  }
  return undefined;
}

export async function launch() {
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? cachedShell() });
  }
}
