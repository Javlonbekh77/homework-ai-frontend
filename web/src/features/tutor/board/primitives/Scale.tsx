/**
 * Tarozi: tenglamaning eng tushunarli rasmi. Chap palla = chap tomon, oʻng palla = oʻng tomon.
 * "x" — olovrang quti (nomaʼlum), son — temir tosh. Bir xil id bilan qayta yozilsa, oʻsha tarozi
 * yangilanadi: olingan toshlar yuqoriga uchib ketadi, yangilari tushadi, shayin qiyshayadi yoki tekislanadi.
 */
import { useEffect, useRef, useState } from "react";
import { animate, AnimatePresence, motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { CELL, u } from "../engine";
import { useReduce, type PrimitiveProps } from "./common";

const L = u(5.6); // shayin yarmi
const HANG = u(2.2); // ip uzunligi
const PAN = u(5.6); // palla kengligi
const POLE = u(5.4);
const MAX_DEG = 11;

const isX = (s: string) => /^[a-z]$/i.test(s);
const itemW = (s: string) => (isX(s) ? u(1.1) : u(1.08 + 0.42 * Math.min(1, Math.log10(Math.max(1, Number(s) || 1)) / 1.4)));
const itemH = (s: string) => (isX(s) ? u(1.1) : u(1.08));

function Weight({ label }: { label: string }) {
  const w = itemW(label);
  const h = itemH(label);
  if (isX(label))
    return (
      <g>
        <rect x={-w / 2} y={-h} width={w} height={h} rx={8} fill="url(#scale-box)" stroke="#9C2E12" strokeWidth={2.5} />
        <path d={`M${-w / 2 + 6} ${-h + 8} H${w / 2 - 6}`} stroke="#FFC08A" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
        <text y={-h / 2 + 2} textAnchor="middle" dominantBaseline="middle" fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic" fontSize={h * 0.66} fill="#fff" fontWeight={700}>
          {label}
        </text>
      </g>
    );
  return (
    <g>
      {/* ilgak */}
      <path d={`M${-w * 0.16} ${-h + 2} Q0 ${-h - h * 0.38} ${w * 0.16} ${-h + 2}`} fill="none" stroke="#5E6B85" strokeWidth={5} />
      <path d={`M${-w / 2 + 6} 0 L${-w / 2 + 12} ${-h} H${w / 2 - 12} L${w / 2 - 6} 0 Z`} fill="url(#scale-iron)" stroke="#2E3850" strokeWidth={2.5} strokeLinejoin="round" />
      <text y={-h / 2 + 3} textAnchor="middle" dominantBaseline="middle" fontFamily="Onest, sans-serif" fontWeight={800} fontSize={Math.min(h * 0.46, (w / label.length) * 1.3)} fill="#FFE7A3">
        {label}
      </text>
    </g>
  );
}

/** palladagi toshlar: qatorga teriladi, sigʻmasa — ustiga ikkinchi qator */
function place(list: string[]) {
  const rows: { s: string; i: number }[][] = [[]];
  let wsum = 0;
  list.forEach((s, i) => {
    const w = itemW(s) + 6;
    if (wsum + w > PAN - 10 && rows[rows.length - 1].length) {
      rows.push([]);
      wsum = 0;
    }
    rows[rows.length - 1].push({ s, i });
    wsum += w;
  });
  const out: { s: string; i: number; x: number; y: number }[] = [];
  let y = 0;
  rows.forEach((row) => {
    const total = row.reduce((t, it) => t + itemW(it.s) + 6, -6);
    let x = -total / 2;
    row.forEach((it) => {
      out.push({ ...it, x: x + itemW(it.s) / 2, y });
      x += itemW(it.s) + 6;
    });
    y -= Math.max(...row.map((it) => itemH(it.s))) + 4;
  });
  return out;
}

function Pan({ side, items, live, delay }: { side: "left" | "right"; items: string[]; live: boolean; delay: number }) {
  const placed = place(items);
  return (
    <g>
      {/* iplar */}
      <path d={`M0 ${-HANG} L${-PAN / 2 + 8} 0 M0 ${-HANG} L${PAN / 2 - 8} 0`} stroke="#D8B464" strokeWidth={3} strokeLinecap="round" />
      {/* palla */}
      <path d={`M${-PAN / 2} 0 Q0 ${CELL * 0.9} ${PAN / 2} 0 Z`} fill="url(#scale-pan)" stroke="#8A6A2A" strokeWidth={2.5} />
      <AnimatePresence initial={live}>
        {placed.map((p, k) => (
          <motion.g
            key={`${side}-${p.i}-${p.s}`}
            initial={{ opacity: 0, x: p.x, y: p.y - u(3) }}
            animate={{ opacity: 1, x: p.x, y: p.y }}
            exit={{ opacity: 0, y: p.y - u(2.6), x: p.x + (side === "left" ? -u(1) : u(1)), transition: { duration: 0.55, ease: "easeIn" } }}
            transition={{ delay: delay + k * 0.16, type: "spring", stiffness: 420, damping: 22 }}
          >
            <Weight label={p.s} />
          </motion.g>
        ))}
      </AnimatePresence>
    </g>
  );
}

export function Scale({ a, item, live }: PrimitiveProps<ActionOf<"scale">>) {
  const reduce = useReduce();
  const anim = live && !reduce;
  const target = (a.tilt ?? 0) * MAX_DEG;
  const [deg, setDeg] = useState(anim && item.upd === undefined ? 0 : target);
  const cur = useRef(deg);
  cur.current = deg;
  useEffect(() => {
    if (!anim) {
      setDeg(target);
      return;
    }
    const c = animate(cur.current, target, { type: "spring", stiffness: 60, damping: 7, delay: 0.55, onUpdate: setDeg });
    return () => c.stop();
  }, [target, anim]);

  const [x, y] = [u(a.at[0]), u(a.at[1])];
  const t = (deg * Math.PI) / 180;
  const lx = -L * Math.cos(t);
  const ly = -L * Math.sin(t);
  const rx = L * Math.cos(t);
  const ry = L * Math.sin(t);
  const fresh = anim && item.upd === undefined;

  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <linearGradient id="scale-box" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FF8A3D" />
          <stop offset="1" stopColor="#E0461C" />
        </linearGradient>
        <linearGradient id="scale-iron" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6F7C99" />
          <stop offset="1" stopColor="#3B4762" />
        </linearGradient>
        <linearGradient id="scale-pan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5D27A" />
          <stop offset="1" stopColor="#C8922E" />
        </linearGradient>
        <linearGradient id="scale-brass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#C8922E" />
          <stop offset="0.5" stopColor="#FFE08A" />
          <stop offset="1" stopColor="#C8922E" />
        </linearGradient>
      </defs>
      <motion.g initial={fresh ? { opacity: 0, y: u(1) } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
        {/* ustun va poydevor */}
        <rect x={-9} y={0} width={18} height={POLE} rx={6} fill="url(#scale-brass)" />
        <path d={`M${-u(2.2)} ${POLE + u(0.7)} Q0 ${POLE - u(0.5)} ${u(2.2)} ${POLE + u(0.7)} Z`} fill="url(#scale-brass)" stroke="#8A6A2A" strokeWidth={2.5} />
        {/* muvozanat koʻrsatkichi */}
        <path d={`M0 ${u(0.3)} L${Math.sin(-t) * u(1.6)} ${u(0.3) + Math.cos(t) * u(1.6)}`} stroke="#F2600C" strokeWidth={4} strokeLinecap="round" />
        {/* shayin */}
        {/* gradient nol balandlikdagi chiziqda ishlamaydi — shayin oddiy rangda, ustida yaltiroq chiziq */}
        <path d={`M${lx} ${ly} L${rx} ${ry}`} stroke="#8A6A2A" strokeWidth={17} strokeLinecap="round" />
        <path d={`M${lx} ${ly} L${rx} ${ry}`} stroke="#E9BE55" strokeWidth={13} strokeLinecap="round" />
        <path d={`M${lx} ${ly - 3} L${rx} ${ry - 3}`} stroke="#FFEAA6" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
        <circle r={u(0.42)} fill="#FFE08A" stroke="#8A6A2A" strokeWidth={3} />
        <circle cx={lx} cy={ly} r={7} fill="#FFE08A" stroke="#8A6A2A" strokeWidth={2} />
        <circle cx={rx} cy={ry} r={7} fill="#FFE08A" stroke="#8A6A2A" strokeWidth={2} />
      </motion.g>
      <g transform={`translate(${lx} ${ly + HANG})`}>
        <Pan side="left" items={a.left} live={anim} delay={fresh ? 0.5 : 0.15} />
      </g>
      <g transform={`translate(${rx} ${ry + HANG})`}>
        <Pan side="right" items={a.right} live={anim} delay={fresh ? 0.5 + a.left.length * 0.16 : 0.15} />
      </g>
    </g>
  );
}
