import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { FONT, ink, Placed, texHtml, useReduce, type PrimitiveProps } from "./common";

/** Formula (KaTeX): chapdan oʻngga ochiladi, xuddi boʻr bilan yozilayotgandek */
export function WriteMath({ a, live }: PrimitiveProps<ActionOf<"write_math">>) {
  const reduce = useReduce();
  const fs = FONT[a.size ?? "m"];
  const dur = Math.min(1.8, 0.45 + a.tex.length * 0.05);
  return (
    <Placed id={a.id} at={a.at} height={fs * 2}>
      <motion.span
        className="board-math"
        style={{ fontSize: fs, color: ink(a.color) }}
        initial={live ? (reduce ? { opacity: 0 } : { clipPath: "inset(-20% 100% -20% 0)" }) : false}
        animate={reduce ? { opacity: 1 } : { clipPath: "inset(-20% -5% -20% 0)" }}
        transition={{ duration: reduce ? 0.3 : dur, ease: "easeOut" }}
        dangerouslySetInnerHTML={{ __html: texHtml(a.tex) }}
      />
    </Placed>
  );
}
