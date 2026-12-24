import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import { useSession } from "@/data/cloud/session";
import { DEMO } from "@/data/demo";
import { t } from "@/i18n";

const a = t.auth;

function Dots({ className, cols, rows }: { className: string; cols: number; rows: number }) {
  return (
    <svg aria-hidden className={`absolute ${className}`} width={cols * 26} height={rows * 22} fill="#FFE0B0" opacity="0.6">
      {Array.from({ length: cols * rows }, (_, i) => (
        <circle key={i} cx={6 + (i % cols) * 26} cy={6 + Math.floor(i / cols) * 22} r="3.4" />
      ))}
    </svg>
  );
}

/** Birinchi sahifa — taqdimotning muqovasi bilan bir xil koʻrinish */
export default function WelcomePage() {
  const nav = useNavigate();
  const inside = useSession((s) => s.status === "in") || DEMO;
  const btn = "inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-[18px] px-8 text-base font-semibold transition-transform active:scale-[0.98] focus-visible:!outline-white sm:w-auto sm:min-w-56";
  return (
    <main
      className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-12 text-center text-[#FFF8EE]"
      style={{ background: "radial-gradient(60% 70% at 50% 38%, rgba(255,180,92,0.4), rgba(255,180,92,0)), linear-gradient(120deg, #A92C12 0%, #C64A0B 42%, #E85A0C 72%, #FF9A3D 100%)" }}
    >
      <svg aria-hidden viewBox="0 0 420 356" className="absolute right-0 top-0 -z-10 w-[min(44vw,420px)]">
        <path d="M0 0C40 190 190 340 420 356V0Z" fill="#FFD08A" opacity="0.28" />
        <path d="M168 0C190 130 290 236 420 252V0Z" fill="#FFC27A" opacity="0.75" />
      </svg>
      <svg aria-hidden viewBox="0 0 860 274" className="absolute bottom-0 left-0 -z-10 w-[min(90vw,860px)]">
        <path d="M0 0C260-6 420 94 600 184 700 234 780 262 860 274H0Z" fill="#FFD08A" opacity="0.2" />
        <path d="M0 78C230 62 380 134 520 204 580 234 620 256 664 274H0Z" fill="#7E1D0A" opacity="0.6" />
      </svg>
      <Dots className="left-6 top-6 -z-10 hidden sm:block" cols={5} rows={4} />
      <Dots className="bottom-6 right-6 -z-10 hidden sm:block" cols={5} rows={4} />

      <motion.div className="flex flex-col items-center gap-1 lg:flex-row lg:gap-7" initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 20 }}>
        <Uchqun mood="happy" size={140} className="h-auto w-28 sm:w-32 lg:w-36" />
        <h1 className="font-display text-[clamp(38px,11.5vw,112px)] font-bold leading-[1.1] tracking-tight">{t.app.name}</h1>
      </motion.div>
      <div aria-hidden className="mt-5 h-2 w-28 rounded-full bg-[#FFD08A] lg:mt-7" />
      <p className="mt-6 text-[clamp(18px,2.4vw,32px)] font-medium leading-snug">
        {a.motto.map((m) => (
          <span key={m} className="block sm:inline">
            {m}{" "}
          </span>
        ))}
      </p>

      <motion.div className="mt-10 flex w-full max-w-sm flex-col justify-center gap-3 sm:max-w-none sm:flex-row lg:mt-14" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>
        {inside ? (
          <button type="button" onClick={() => nav("/")} className={`${btn} bg-[#FFF8EE] text-[#A92C12] shadow-xl`}>
            {a.openApp} <ArrowRight className="size-5" />
          </button>
        ) : (
          <>
            <button type="button" onClick={() => nav("/login")} className={`${btn} bg-[#FFF8EE] text-[#A92C12] shadow-xl`}>
              {a.login} <ArrowRight className="size-5" />
            </button>
            <button type="button" onClick={() => nav("/register")} className={`${btn} border-2 border-[#FFF8EE]/80 bg-[#7E1D0A]/45`}>
              {a.register}
            </button>
          </>
        )}
      </motion.div>
    </main>
  );
}
