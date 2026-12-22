import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { u } from "../engine";
import { FONT, ink, Placed, texHtml, useReduce, type PrimitiveProps } from "./common";

/**
 * Bir ifodani keyingisiga aylantirish. Joyi oʻsha boʻlsa — eski xiralashadi, yangisi ustiga "oqib" tushadi;
 * boshqa joy boʻlsa — eski ifoda oʻrnidan yangi joyga suzib oʻtadi.
 */
export function Transform({ a, item, live, state }: PrimitiveProps<ActionOf<"transform">>) {
  const reduce = useReduce();
  const src = state.byId.get(a.from)?.a;
  const srcSize = src && "size" in src && typeof src.size === "string" ? src.size : undefined;
  const at = a.at ?? item.flyFrom ?? [2, 2];
  const fs = FONT[a.size ?? srcSize ?? "m"];
  const from = item.flyFrom;
  const fly = live && !reduce && from && (from[0] !== at[0] || from[1] !== at[1]);
  return (
    <Placed id={a.id} at={at} height={fs * 2}>
      <motion.span
        className="board-math"
        style={{ fontSize: fs, color: ink() }}
        initial={live ? (fly ? { x: u(from![0] - at[0]), y: u(from![1] - at[1]), opacity: 0.5 } : { opacity: 0, y: reduce ? 0 : -10, filter: "blur(4px)" }) : false}
        animate={{ x: 0, y: 0, opacity: 1, filter: "blur(0px)" }}
        transition={{ duration: fly ? 0.9 : 0.6, ease: [0.2, 0.8, 0.2, 1] }}
        dangerouslySetInnerHTML={{ __html: texHtml(a.tex) }}
      />
    </Placed>
  );
}
