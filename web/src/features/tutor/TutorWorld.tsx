/**
 * Uchqun doskasi — alohida "olam": ilovaning menyusi yoʻq, butun ekran — katakli fazo.
 * Kirishda qisqa portal animatsiyasi (faqat birinchi kirishda), keyin sahifa (Outlet).
 */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import "@fontsource/caveat/600.css";
import "@fontsource/caveat/700.css";
import "katex/dist/katex.min.css";
import "./tutor.css";
import { useEnsureRole } from "@/app/layout/RoleLayouts";
import { FlameIcon } from "@/design/Uchqun";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const tt = t.tutorBoard;

type Theme = "night" | "day";
const ThemeCtx = createContext<{ theme: Theme; toggle: () => void; ready: boolean }>({ theme: "night", toggle: () => {}, ready: true });
export const useBoardTheme = () => useContext(ThemeCtx);

/** "Boshqa olamga tushish": koʻk doira ekranni yutadi, Uchqun uchib kiradi */
function Portal({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion();
  useEffect(() => {
    const id = window.setTimeout(onDone, reduce ? 150 : 850);
    return () => window.clearTimeout(id);
  }, [onDone, reduce]);
  return (
    <motion.div className="tutor-portal" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      <motion.div
        className="absolute inset-0"
        style={{ background: "radial-gradient(circle at 50% 50%, #1d4fa8, #061634 70%)" }}
        initial={reduce ? { opacity: 0 } : { clipPath: "circle(0% at 50% 55%)" }}
        animate={reduce ? { opacity: 1 } : { clipPath: "circle(150% at 50% 55%)" }}
        transition={{ duration: 0.6, ease: [0.7, 0, 0.3, 1] }}
      />
      <motion.div
        className="relative flex flex-col items-center gap-3"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, y: 80 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ delay: reduce ? 0 : 0.2, type: "spring", stiffness: 220, damping: 16 }}
      >
        <FlameIcon size={64} />
        <p className="font-display text-base font-semibold text-white/90">{tt.enter}</p>
      </motion.div>
    </motion.div>
  );
}

export default function TutorWorld() {
  useEnsureRole("student");
  const [entering, setEntering] = useState(true);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("sc-board-theme") === "day" ? "day" : "night"));
  const ctx = useMemo(
    () => ({
      theme,
      ready: !entering,
      toggle: () =>
        setTheme((p) => {
          const n = p === "night" ? "day" : "night";
          localStorage.setItem("sc-board-theme", n);
          return n;
        }),
    }),
    [theme, entering],
  );

  // olam ichida sahifa aylanmaydi, telefon "tortib yangilash" qilmaydi
  useEffect(() => {
    const prev = [document.body.style.overflow, document.documentElement.style.overscrollBehavior];
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";
    return () => {
      document.body.style.overflow = prev[0];
      document.documentElement.style.overscrollBehavior = prev[1];
    };
  }, []);

  return (
    <ThemeCtx.Provider value={ctx}>
      <div className={cn("tutor-world", theme === "day" && "is-day")}>
        <motion.main className="tutor-main" initial={{ opacity: 0 }} animate={{ opacity: entering ? 0 : 1 }} transition={{ duration: 0.35 }}>
          <Outlet />
        </motion.main>
        <AnimatePresence>{entering && <Portal onDone={() => setEntering(false)} />}</AnimatePresence>
      </div>
    </ThemeCtx.Provider>
  );
}
