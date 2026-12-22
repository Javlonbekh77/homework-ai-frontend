import { motion } from "motion/react";
import type { ActionOf, Pt } from "../../scenario";
import { u } from "../engine";
import { hashKey, ink, Label, P, Stroke, useReduce, wobblyLine, type PrimitiveProps } from "./common";

/** Uchburchak, toʻrtburchak, koʻpburchak (tomonlar birma-bir chiziladi) yoki aylana */
export function Shape({ a, item, live }: PrimitiveProps<ActionOf<"shape">>) {
  const reduce = useReduce();
  const color = ink(a.color);
  const seq = live && !reduce;
  const seed = hashKey(item.key);
  if (a.kind === "circle") {
    const [cx, cy] = P(a.center ?? [12, 8]);
    const r = u(a.r ?? 2);
    const d = `M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx - r} ${cy} A${r} ${r} 0 1 1 ${cx + r - 0.1} ${cy - 1}`;
    return (
      <g>
        <Stroke d={d} live={live} color={color} duration={1} />
        <circle cx={cx} cy={cy} r={4} fill={color} />
        {a.labels?.[0] && <Label x={cx} y={cy + 24} text={a.labels[0]} color={color} live={live} delay={0.8} />}
      </g>
    );
  }
  let pts: Pt[] = a.points ?? [];
  if (a.kind === "rect" && pts.length === 2) pts = [pts[0], [pts[1][0], pts[0][1]], pts[1], [pts[0][0], pts[1][1]]];
  if (pts.length < 2) return null;
  const px = pts.map(P);
  const cx = px.reduce((s, p) => s + p[0], 0) / px.length;
  const cy = px.reduce((s, p) => s + p[1], 0) / px.length;
  return (
    <g>
      {px.map((p, i) => (
        <Stroke key={i} d={wobblyLine(p, px[(i + 1) % px.length], seed + i, 1.4)} live={live} color={color} delay={seq ? i * 0.45 : 0} duration={0.45} />
      ))}
      {(a.labels ?? []).map((l, i) => {
        const p = px[i];
        if (!p || !l) return null;
        const dx = p[0] - cx;
        const dy = p[1] - cy;
        const k = 26 / (Math.hypot(dx, dy) || 1);
        return <Label key={i} x={p[0] + dx * k} y={p[1] + dy * k} text={l} color={color} size={30} live={live} delay={seq ? px.length * 0.45 + i * 0.15 : 0} />;
      })}
    </g>
  );
}

/** Burchak yoyi: at = [A, B (uchi), C] */
export function Angle({ a, live }: PrimitiveProps<ActionOf<"angle">>) {
  const reduce = useReduce();
  const [A, B, C] = a.at.map(P);
  const r = u(0.9);
  const a1 = Math.atan2(A[1] - B[1], A[0] - B[0]);
  let a2 = Math.atan2(C[1] - B[1], C[0] - B[0]);
  let diff = a2 - a1;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  a2 = a1 + diff;
  const s = [B[0] + r * Math.cos(a1), B[1] + r * Math.sin(a1)];
  const e = [B[0] + r * Math.cos(a2), B[1] + r * Math.sin(a2)];
  const sweep = diff > 0 ? 1 : 0;
  const right = Math.abs(Math.abs(diff) - Math.PI / 2) < 0.03;
  const mid = a1 + diff / 2;
  const color = ink(a.color ?? "gold");
  const d = right
    ? (() => {
        const q = u(0.55);
        const p1 = [B[0] + q * Math.cos(a1), B[1] + q * Math.sin(a1)];
        const p3 = [B[0] + q * Math.cos(a2), B[1] + q * Math.sin(a2)];
        const p2 = [p1[0] + p3[0] - B[0], p1[1] + p3[1] - B[1]];
        return `M${p1.join(" ")} L${p2.join(" ")} L${p3.join(" ")}`;
      })()
    : `M${s.join(" ")} A${r} ${r} 0 0 ${sweep} ${e.join(" ")}`;
  return (
    <g>
      <Stroke d={d} live={live} color={color} width={3} duration={0.5} />
      {a.label && <Label x={B[0] + (r + 26) * Math.cos(mid)} y={B[1] + (r + 26) * Math.sin(mid)} text={a.label} color={color} size={28} live={live} delay={reduce ? 0 : 0.4} />}
      <motion.circle cx={B[0]} cy={B[1]} r={3} fill={color} initial={false} />
    </g>
  );
}
