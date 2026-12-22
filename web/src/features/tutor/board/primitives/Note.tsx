import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { hashKey, Placed, texHtml, useReduce, type PrimitiveProps } from "./common";

/** Qoida kartochkasi (yopishqoq qogʻoz): biroz qiyshiq tushadi */
export function Note({ a, item, live }: PrimitiveProps<ActionOf<"note">>) {
  const reduce = useReduce();
  const tilt = ((hashKey(item.key) % 5) - 2) * 0.8 - 1.5;
  const lines = (a.title ? 1 : 0) + (a.text ? Math.ceil(a.text.length / 26) : 0) + (a.tex ? 1.4 : 0);
  const h = Math.max(110, 40 + lines * 38);
  return (
    <Placed id={a.id} at={a.at} height={h} width={300}>
      <motion.div
        className="board-note"
        style={{ rotate: tilt }}
        initial={live ? (reduce ? { opacity: 0 } : { opacity: 0, y: -40, rotate: tilt - 8, scale: 1.08 }) : false}
        animate={{ opacity: 1, y: 0, rotate: tilt, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
      >
        {a.title && <p className="board-note-title">{a.title}</p>}
        {a.text && <p className="board-note-text">{a.text}</p>}
        {a.tex && <p className="board-note-tex" dangerouslySetInnerHTML={{ __html: texHtml(a.tex) }} />}
      </motion.div>
    </Placed>
  );
}
