/**
 * Pitsa: kasrning eng tushunarli rasmi. Avval butun pitsa "tap" etib tushadi, keyin pichoq
 * boʻlaklarga kesadi, soʻng tanlangan boʻlaklar rangli hoshiya bilan tashqariga chiqadi.
 * Tanlanmagan boʻlaklar xiraroq qoladi.
 */
import { motion } from "motion/react";
import type { ActionOf, BoardColor } from "../../scenario";
import { u } from "../engine";
import { hashKey, ink, useReduce, type PrimitiveProps } from "./common";

const TAU = Math.PI * 2;

function wedge(r: number, a0: number, a1: number) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 ${large} 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`;
}

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

/** Bitta boʻlak: qobiq, pishloq, kolbasa */
function Slice({ r, a0, a1, seed }: { r: number; a0: number; a1: number; seed: number }) {
  const crust = r;
  const cheese = r * 0.86;
  const span = a1 - a0;
  const peps: [number, number, number][] = [];
  const n = Math.max(1, Math.round((span / TAU) * 9));
  for (let i = 0; i < n; i++) {
    const t = a0 + span * (0.18 + 0.64 * rand(seed + i * 3));
    const d = cheese * (0.3 + 0.55 * rand(seed + i * 3 + 1));
    peps.push([Math.cos(t) * d, Math.sin(t) * d, r * (0.08 + 0.03 * rand(seed + i))]);
  }
  return (
    <g>
      <path d={wedge(crust, a0, a1)} fill="#E7A75A" />
      <path d={wedge(cheese, a0, a1)} fill="#FFD56A" />
      {/* erigan pishloq dogʻlari */}
      <path d={wedge(cheese * 0.7, a0 + span * 0.15, a1 - span * 0.25)} fill="#FFE596" opacity={0.6} />
      {peps.map(([x, y, pr], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={pr} fill="#D23B2A" />
          <circle cx={x - pr * 0.3} cy={y - pr * 0.3} r={pr * 0.35} fill="#F0634E" />
        </g>
      ))}
    </g>
  );
}

export function Pizza({ a, item, live }: PrimitiveProps<ActionOf<"pizza">>) {
  const reduce = useReduce();
  const anim = live && !reduce;
  const r = u(a.r ?? 2.6);
  const [x, y] = [u(a.at[0]), u(a.at[1])];
  const n = a.slices;
  const seed = hashKey(item.key);
  const colorOf = (i: number): BoardColor | null =>
    a.colors ? (a.colors[i] ?? null) : i < (a.filled ?? 0) ? (a.color ?? "fire") : null;
  const start = -Math.PI / 2;
  const cutT = 0.55; // pitsa tushgandan keyin kesish
  const popT = cutT + n * 0.12 + 0.2;
  let order = 0;

  return (
    <g transform={`translate(${x} ${y})`}>
      {/* soya va laganda */}
      <ellipse cx={0} cy={r * 0.12} rx={r * 1.12} ry={r * 1.08} fill="#000" opacity={0.25} />
      <motion.g initial={anim ? { scale: 0.2, opacity: 0, y: -r * 0.6 } : live ? { opacity: 0 } : false} animate={{ scale: 1, opacity: 1, y: 0 }} transition={anim ? { type: "spring", stiffness: 260, damping: 16 } : { duration: 0.3 }}>
        <circle r={r * 1.1} fill="#F4F1EA" opacity={0.92} />
        <circle r={r * 1.1} fill="none" stroke="#D9D2C3" strokeWidth={3} />
        {Array.from({ length: n }, (_, i) => {
          const a0 = start + (i / n) * TAU;
          const a1 = start + ((i + 1) / n) * TAU;
          const mid = (a0 + a1) / 2;
          const col = colorOf(i);
          const out = col && n > 1 ? r * 0.16 : 0;
          const k = col ? order++ : 0;
          return (
            <motion.g
              key={i}
              initial={anim ? { x: 0, y: 0, opacity: 1 } : false}
              animate={{ x: Math.cos(mid) * out, y: Math.sin(mid) * out, opacity: col || n === 1 ? 1 : 0.38 }}
              transition={{ delay: anim ? popT + k * 0.25 : 0, type: "spring", stiffness: 300, damping: 18 }}
            >
              <Slice r={r} a0={a0} a1={a1} seed={seed + i * 17} />
              {col && (
                <motion.path
                  d={wedge(r, a0, a1)}
                  fill={ink(col)}
                  fillOpacity={0.28}
                  stroke={ink(col)}
                  strokeWidth={5}
                  strokeLinejoin="round"
                  initial={anim ? { opacity: 0 } : false}
                  animate={{ opacity: 1 }}
                  transition={{ delay: anim ? popT + k * 0.25 : 0, duration: 0.3 }}
                />
              )}
            </motion.g>
          );
        })}
        {/* pichoq izlari */}
        {n > 1 &&
          Array.from({ length: n }, (_, i) => {
            const t = start + (i / n) * TAU;
            return (
              <motion.line
                key={`c${i}`}
                x1={0}
                y1={0}
                x2={Math.cos(t) * r * 1.02}
                y2={Math.sin(t) * r * 1.02}
                stroke="#8A4B1C"
                strokeWidth={3}
                strokeLinecap="round"
                initial={anim ? { pathLength: 0 } : false}
                animate={{ pathLength: 1 }}
                transition={{ delay: anim ? cutT + i * 0.12 : 0, duration: 0.18 }}
              />
            );
          })}
      </motion.g>
    </g>
  );
}

/** Pitsa animatsiyasi qancha davom etadi (tovushlar uchun) */
export const pizzaTiming = (a: ActionOf<"pizza">) => {
  const n = a.slices;
  const cut = 0.55;
  const filled = a.colors ? a.colors.filter(Boolean).length : (a.filled ?? 0);
  return { cuts: n > 1 ? Array.from({ length: n }, (_, i) => cut + i * 0.12) : [], pops: Array.from({ length: filled }, (_, k) => cut + n * 0.12 + 0.2 + k * 0.25) };
};
