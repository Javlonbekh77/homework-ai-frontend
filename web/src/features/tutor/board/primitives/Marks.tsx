import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { useGeo } from "../geo";
import { hashKey, ink, Stroke, useReduce, wobblyLine, wobblyPoly, type PrimitiveProps } from "./common";

/** Ifodaning bir qismini marker bilan boʻyash (yozuv ostida) */
export function Highlight({ a, item, live }: PrimitiveProps<ActionOf<"highlight">>) {
  const geo = useGeo();
  const reduce = useReduce();
  const r = geo.partRect(a.target, a.part);
  if (!r) return null;
  const pad = 6;
  return (
    <motion.rect
      x={r.x - pad}
      y={r.y + r.h * 0.12}
      width={r.w + pad * 2}
      height={r.h * 0.8}
      rx={8}
      fill={ink(a.color ?? "fire")}
      opacity={0.32}
      style={{ transformOrigin: `${r.x - pad}px 0px`, transformBox: "view-box" }}
      initial={live ? (reduce ? { opacity: 0 } : { scaleX: 0 }) : false}
      animate={{ scaleX: 1, opacity: 0.32 }}
      transition={{ duration: 0.55, ease: "easeOut" }}
      data-key={item.key}
    />
  );
}

export function Underline({ a, item, live }: PrimitiveProps<ActionOf<"underline">>) {
  const geo = useGeo();
  const r = geo.partRect(a.target, a.part);
  if (!r) return null;
  const y = r.y + r.h + 4;
  return <Stroke d={wobblyLine([r.x - 4, y], [r.x + r.w + 4, y + 1], hashKey(item.key), 1.4)} live={live} color={ink(a.color ?? "fire")} width={4} duration={0.45} />;
}

export function CrossOut({ a, item, live }: PrimitiveProps<ActionOf<"cross_out">>) {
  const geo = useGeo();
  const r = geo.partRect(a.target, a.part);
  if (!r) return null;
  return <Stroke d={wobblyLine([r.x - 4, r.y + r.h - 2], [r.x + r.w + 4, r.y + 2], hashKey(item.key), 1.2)} live={live} color={ink("ember")} width={4} duration={0.4} />;
}

/** Javobni ramkaga olish: ramka atrofida aylanib chiziladi */
export function Box({ a, item, live }: PrimitiveProps<ActionOf<"box">>) {
  const geo = useGeo();
  const reduce = useReduce();
  const r = geo.rect(a.target);
  if (!r) return null;
  const p = 12;
  const pts: [number, number][] = [
    [r.x - p, r.y - p + 2],
    [r.x + r.w + p, r.y - p],
    [r.x + r.w + p - 2, r.y + r.h + p],
    [r.x - p + 1, r.y + r.h + p - 1],
  ];
  const color = ink(a.color ?? "gold");
  return (
    <g>
      {live && !reduce && (
        <motion.rect
          x={r.x - p}
          y={r.y - p}
          width={r.w + p * 2}
          height={r.h + p * 2}
          rx={10}
          fill={color}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.22, 0.1] }}
          transition={{ delay: 0.9, duration: 1.2 }}
        />
      )}
      <Stroke d={wobblyPoly(pts, hashKey(item.key))} live={live} color={color} width={4.5} duration={1} />
    </g>
  );
}
