import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RotateCcw } from "lucide-react";
import { MathText } from "@/design/Math";
import { t } from "@/i18n";

/** Doska: qadamlar boʻr bilan yozilgandek chapdan oʻngga paydo boʻladi */
export function Chalkboard({ steps }: { steps: string[] }) {
  const [run, setRun] = useState(0);
  const reduce = useReducedMotion();
  return (
    <figure className="relative mt-2 overflow-hidden rounded-[16px] border-[6px] border-[#7A5233] bg-[var(--chalk-bg,#24392F)] p-4 pr-12 shadow-inner" aria-label={t.tutor.board}>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:6px_6px]" />
      <ol key={run} className="relative space-y-2.5 text-lg font-medium text-[#F4F1E8] md:text-xl [&_.katex]:text-[1.15em]">
        {steps.map((st, i) => (
          <motion.li
            key={st}
            initial={reduce ? false : { clipPath: "inset(0 100% 0 0)", opacity: 0.4 }}
            animate={{ clipPath: "inset(0 0% 0 0)", opacity: 1 }}
            transition={{ delay: 0.3 + i * 0.9, duration: 0.8, ease: "easeOut" }}
          >
            <MathText text={`$${st}$`} />
          </motion.li>
        ))}
      </ol>
      <motion.span
        aria-hidden
        className="absolute bottom-2 right-14 h-2 w-8 rounded-full bg-[#F4F1E8]/80"
        initial={{ x: -120, opacity: 0 }}
        animate={{ x: 0, opacity: [0, 1, 1, 0] }}
        transition={{ duration: steps.length * 0.9 + 0.4 }}
        key={`chalk-${run}`}
      />
      <button type="button" onClick={() => setRun(run + 1)} aria-label={t.tutor.replay} className="absolute right-2 top-2 grid size-10 place-items-center rounded-full text-[#F4F1E8]/80 hover:bg-white/10">
        <RotateCcw className="size-4" />
      </button>
    </figure>
  );
}
