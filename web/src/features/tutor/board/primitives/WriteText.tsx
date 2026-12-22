import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { FONT, ink, Placed, useReduce, type PrimitiveProps } from "./common";

/** Qoʻlyozma matn: harfma-harf yoziladi */
export function WriteText({ a, live }: PrimitiveProps<ActionOf<"write_text">>) {
  const reduce = useReduce();
  const fs = FONT[a.size ?? "m"] * 1.15;
  const chars = Array.from(a.text);
  const per = Math.min(0.045, 1.6 / Math.max(chars.length, 1));
  return (
    <Placed id={a.id} at={a.at} height={fs * 1.6}>
      <span className="board-hand" style={{ fontSize: fs, color: ink(a.color) }} aria-label={a.text}>
        {live && !reduce
          ? chars.map((c, i) => (
              <motion.span key={i} aria-hidden initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * per, duration: 0.12 }}>
                {c}
              </motion.span>
            ))
          : (
              <motion.span initial={live ? { opacity: 0 } : false} animate={{ opacity: 1 }}>
                {a.text}
              </motion.span>
            )}
      </span>
    </Placed>
  );
}
