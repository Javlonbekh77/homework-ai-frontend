import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { u } from "../engine";
import { hashKey, ink, Label, P, Stroke, useReduce, wobblyLine, type PrimitiveProps } from "./common";

/** Son oʻqi: oʻq chiziladi, keyin belgilar ketma-ket */
export function NumberLine({ a, item, live }: PrimitiveProps<ActionOf<"number_line">>) {
  const reduce = useReduce();
  const [x1, y] = P(a.from);
  const [x2] = P(a.to);
  const span = a.max - a.min || 1;
  const X = (v: number) => x1 + ((v - a.min) / span) * (x2 - x1);
  const ints = span <= 24 && Number.isInteger(a.min) ? Array.from({ length: Math.floor(span) + 1 }, (_, i) => a.min + i) : [a.min, a.max];
  const color = ink();
  const seq = live && !reduce;
  return (
    <g>
      <Stroke d={wobblyLine([x1 - 14, y], [x2 + 18, y], hashKey(item.key), 1)} live={live} color={color} duration={0.6} />
      <Stroke d={`M${x2 + 6} ${y - 9} L${x2 + 18} ${y} L${x2 + 6} ${y + 9}`} live={live} color={color} delay={0.55} duration={0.2} />
      {ints.map((v, i) => (
        <g key={v}>
          <Stroke d={`M${X(v)} ${y - 8} L${X(v)} ${y + 8}`} live={live} color={color} delay={seq ? 0.5 + i * 0.05 : 0} duration={0.15} width={2.4} />
          <Label x={X(v)} y={y + 28} text={String(v)} color={color} size={24} live={live} delay={seq ? 0.55 + i * 0.05 : 0} />
        </g>
      ))}
      {(a.marks ?? []).map((m, i) => (
        <g key={`m${i}`}>
          <motion.circle
            cx={X(m.value)}
            cy={y}
            r={9}
            fill={ink("fire")}
            style={{ transformOrigin: `${X(m.value)}px ${y}px`, transformBox: "view-box" }}
            initial={live ? { scale: 0 } : false}
            animate={{ scale: 1 }}
            transition={{ delay: seq ? 0.9 + i * 0.35 : 0, type: "spring", stiffness: 500, damping: 15 }}
          />
          {m.label && <Label x={X(m.value)} y={y - 30} text={m.label} color={ink("fire")} size={28} live={live} delay={seq ? 1 + i * 0.35 : 0} />}
        </g>
      ))}
    </g>
  );
}

/** Kasr: boʻlaklarga boʻlingan tasma, toʻldirilganlari birma-bir boʻyaladi */
export function FractionBar({ a, live }: PrimitiveProps<ActionOf<"fraction_bar">>) {
  const reduce = useReduce();
  const [x, y] = P(a.at);
  const w = u(a.width ?? 8);
  const h = u(1.2);
  const pw = w / a.parts;
  const color = ink(a.color ?? "fire");
  const seq = live && !reduce;
  return (
    <g>
      {Array.from({ length: a.parts }, (_, i) => (
        <g key={i}>
          {i < a.filled && (
            <motion.rect
              x={x + i * pw + 3}
              y={y + 3}
              width={pw - 6}
              height={h - 6}
              rx={4}
              fill={color}
              initial={live ? { opacity: 0 } : false}
              animate={{ opacity: 0.85 }}
              transition={{ delay: seq ? 0.6 + i * 0.28 : 0, duration: 0.3 }}
            />
          )}
          <Stroke d={`M${x + i * pw} ${y} h${pw} v${h} h${-pw} Z`} live={live} color={ink()} width={2.6} delay={seq ? i * 0.08 : 0} duration={0.45} />
        </g>
      ))}
    </g>
  );
}

/** 10 × 10 foiz katagi: kataklar toʻlqin boʻlib toʻladi */
export function PercentGrid({ a, live }: PrimitiveProps<ActionOf<"percent_grid">>) {
  const reduce = useReduce();
  const [x, y] = P(a.at);
  const s = u(a.size ?? 5);
  const c = s / 10;
  const color = ink(a.color ?? "fire");
  const seq = live && !reduce;
  return (
    <g>
      <rect x={x} y={y} width={s} height={s} fill="none" stroke={ink()} strokeOpacity={0.35} strokeWidth={1.5} />
      {Array.from({ length: 100 }, (_, i) => {
        const r = Math.floor(i / 10);
        const col = i % 10;
        const on = i < a.filled;
        return (
          <motion.rect
            key={i}
            x={x + col * c + 1.5}
            y={y + r * c + 1.5}
            width={c - 3}
            height={c - 3}
            rx={2}
            fill={on ? color : "transparent"}
            stroke={ink()}
            strokeOpacity={0.25}
            strokeWidth={1}
            initial={live ? { opacity: 0 } : false}
            animate={{ opacity: on ? 0.9 : 1 }}
            transition={{ delay: seq ? (on ? 0.4 + (r + col) * 0.04 : 0.1) : 0, duration: 0.2 }}
          />
        );
      })}
    </g>
  );
}
