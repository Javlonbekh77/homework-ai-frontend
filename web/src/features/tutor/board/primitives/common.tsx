import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import katex from "katex";
import type { BoardColor, BoardSize, Pt } from "../../scenario";
import { INK } from "../../scenario";
import type { BoardState, Item } from "../engine";
import { CELL, u } from "../engine";
import { GeoContext } from "../geo";

export type PrimitiveProps<A> = { item: Item & { a: A }; a: A; live: boolean; state: BoardState };

/** Animatsiya sozlamalari: reduced-motion boʻlsa chizish oʻrniga qisqa paydo boʻlish */
export const MotionCtx = createContext({ reduce: false });
export const useReduce = () => useContext(MotionCtx).reduce;

export const FONT: Record<BoardSize, number> = { s: 26, m: 34, l: 44, xl: 58 };
export const ink = (c?: BoardColor) => INK[c ?? "chalk"];
export const P = (p: Pt) => [u(p[0]), u(p[1])] as const;

/** Qoʻlda chizilgandek: kichik, barqaror "titrash" (har safar bir xil) */
function rnd(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
export function hashKey(s: string) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Toʻgʻri kesma oʻrniga ozgina egilgan chiziq */
export function wobblyLine(a: readonly [number, number], b: readonly [number, number], seed: number, amp = 2.2) {
  const [x1, y1] = a;
  const [x2, y2] = b;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const k1 = (rnd(seed) - 0.5) * amp * 2;
  const k2 = (rnd(seed + 1) - 0.5) * amp * 2;
  const c1 = [x1 + dx * 0.33 + nx * k1, y1 + dy * 0.33 + ny * k1];
  const c2 = [x1 + dx * 0.66 + nx * k2, y1 + dy * 0.66 + ny * k2];
  return `M${x1} ${y1} C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${x2} ${y2}`;
}

export function wobblyPoly(pts: (readonly [number, number])[], seed: number, closed = true) {
  const segs = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return wobblyLine(p, q, seed + i * 7).replace(/^M[^C]+/, "");
  });
  const used = closed ? segs : segs.slice(0, -1);
  return `M${pts[0][0]} ${pts[0][1]} ${used.join(" ")}`;
}

/** Chiziq "chizilib" paydo boʻladi (pathLength 0 → 1) */
export function Stroke({
  d,
  live,
  delay = 0,
  duration = 0.7,
  color,
  width = 3.2,
  dashed,
  fill = "none",
  opacity = 1,
}: {
  d: string;
  live: boolean;
  delay?: number;
  duration?: number;
  color: string;
  width?: number;
  dashed?: boolean;
  fill?: string;
  opacity?: number;
}) {
  const reduce = useReduce();
  const anim = live && !reduce;
  return (
    <motion.path
      d={d}
      fill={fill}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dashed ? "10 9" : undefined}
      initial={anim ? { pathLength: 0, opacity: 0 } : live ? { opacity: 0 } : false}
      animate={dashed ? { opacity } : { pathLength: 1, opacity }}
      transition={{ pathLength: { delay, duration, ease: "easeInOut" }, opacity: { delay, duration: anim ? 0.15 : 0.3 } }}
      style={{ filter: "url(#board-chalk)" }}
    />
  );
}

/** Qoʻlyozma yorliq (Caveat) */
export function Label({ x, y, text, color, size = 26, anchor = "middle", live, delay = 0 }: { x: number; y: number; text: string; color: string; size?: number; anchor?: "start" | "middle" | "end"; live: boolean; delay?: number }) {
  const reduce = useReduce();
  return (
    <motion.g initial={live ? { opacity: 0, y: reduce ? 0 : 6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.35 }}>
      <text x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontFamily="Caveat, cursive" fontWeight={600} fontSize={size} fill={color}>
        {text}
      </text>
    </motion.g>
  );
}

export function texHtml(tex: string) {
  try {
    return katex.renderToString(tex, { throwOnError: false, output: "html", strict: "ignore" });
  } catch {
    return tex.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  }
}

/**
 * Doskadagi HTML yozuv (formula, matn, kartochka): foreignObject ichida.
 * `at` — chap chekka va vertikal oʻrta. Oʻlchami Geo'ga yoziladi.
 */
export function Placed({ id, at, height, children, width }: { id: string; at: Pt; height: number; width?: number; children: ReactNode }) {
  const geo = useContext(GeoContext);
  const ref = useRef<HTMLDivElement>(null);
  const x = u(at[0]);
  const y = u(at[1]) - height / 2;
  const w = width ?? CELL * 24;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const off = geo.register(id, el, x, y);
    const ro = new ResizeObserver(() => geo.bump());
    ro.observe(el);
    // shriftlar (KaTeX, Caveat) yuklanganda oʻlcham oʻzgaradi
    void document.fonts?.ready.then(() => geo.bump());
    return () => {
      ro.disconnect();
      off();
    };
  }, [geo, id, x, y]);
  return (
    <foreignObject x={x} y={y} width={w} height={height} overflow="visible">
      <div style={{ height, display: "flex", alignItems: "center" }}>
        <div ref={ref} style={{ display: "inline-block", whiteSpace: "nowrap" }}>
          {children}
        </div>
      </div>
    </foreignObject>
  );
}

export const fireGlow = "drop-shadow(0 0 6px rgba(242,96,12,.55))";
