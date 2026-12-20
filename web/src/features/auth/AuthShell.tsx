import type { ReactNode } from "react";
import { Logo } from "@/design/Logo";
import { DemoSwitch } from "@/app/DemoSwitch";
import { ThemeToggle } from "@/app/ThemeToggle";

/** Kirish oqimi uchun umumiy qobiq: tepada logo, demo va tema */
export function AuthShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-48 -left-40 size-[480px] rounded-full bg-gold/10 blur-3xl" />
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 md:px-8">
        <Logo to="/welcome" />
        <div className="flex items-center gap-1.5">
          <DemoSwitch compact />
          <ThemeToggle />
        </div>
      </header>
      <main className={`relative z-10 mx-auto px-4 pb-16 md:px-8 ${wide ? "max-w-6xl" : "max-w-xl"}`}>{children}</main>
    </div>
  );
}
