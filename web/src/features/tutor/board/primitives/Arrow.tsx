import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { hashKey, ink, Label, P, Stroke, useReduce, wobblyLine, type PrimitiveProps } from "./common";

/** Strelka (egri boʻlishi mumkin): uchidan uchigacha chiziladi, oxirida uchi paydo boʻladi */
export function Arrow({ a, live }: PrimitiveProps<ActionOf<"arrow">>) {
  const reduce = useReduce();
  const [x1, y1] = P(a.from);
  const [x2, y2] = P(a.to);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const k = (a.curve ?? 0) * len * 0.5;
  const cx = (x1 + x2) / 2 + (-dy / len) * -k;
  const cy = (y1 + y2) / 2 + (dx / len) * -k;
  const d = `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`;
  // uchi: oxirgi yoʻnalish boʻyicha
  const ang = Math.atan2(y2 - cy, x2 - cx);
  const h = 16;
  const head = `M${x2 - h * Math.cos(ang - 0.45)} ${y2 - h * Math.sin(ang - 0.45)} L${x2} ${y2} L${x2 - h * Math.cos(ang + 0.45)} ${y2 - h * Math.sin(ang + 0.45)}`;
  const color = ink(a.color ?? "sky");
  const lx = (x1 + 2 * cx + x2) / 4;
  const ly = (y1 + 2 * cy + y2) / 4 - 22;
  return (
    <g>
      <Stroke d={d} live={live} color={color} width={3.4} duration={0.7} />
      <motion.path
        d={head}
        fill="none"
        stroke={color}
        strokeWidth={3.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={live ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ delay: live && !reduce ? 0.65 : 0, duration: 0.15 }}
      />
      {a.label && <Label x={lx} y={ly} text={a.label} color={color} size={30} live={live} delay={0.5} />}
    </g>
  );
}

export function Line({ a, item, live }: PrimitiveProps<ActionOf<"line">>) {
  const color = ink(a.color);
  if (a.dashed) return <Stroke d={`M${P(a.from).join(" ")} L${P(a.to).join(" ")}`} live={live} color={color} dashed opacity={0.85} />;
  return <Stroke d={wobblyLine(P(a.from), P(a.to), hashKey(item.key), 1.6)} live={live} color={color} />;
}

export function Point({ a, live }: PrimitiveProps<ActionOf<"point">>) {
  const reduce = useReduce();
  const [x, y] = P(a.at);
  const color = ink(a.color ?? "fire");
  return (
    <g>
      <motion.circle
        cx={x}
        cy={y}
        r={8}
        fill={color}
        style={{ transformOrigin: `${x}px ${y}px`, transformBox: "view-box" }}
        initial={live ? (reduce ? { opacity: 0 } : { scale: 0 }) : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 14 }}
      />
      {a.label && <Label x={x + 16} y={y - 18} text={a.label} color={ink()} anchor="start" live={live} delay={0.2} />}
    </g>
  );
}
