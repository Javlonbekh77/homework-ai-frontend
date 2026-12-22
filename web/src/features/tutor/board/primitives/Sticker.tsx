/**
 * Stikerlar: oq qirrali "yopishtirma" (kesib olingandek), biroz qiyshiq; prujina bilan "tap" etib yopishadi
 * va atrofga uchqunlar sochiladi.
 */
import { motion } from "motion/react";
import type { ActionOf } from "../../scenario";
import { u } from "../engine";
import { useReduce, type PrimitiveProps } from "./common";

const W = "#FFFFFF";
const OUT = { stroke: W, strokeWidth: 14, strokeLinejoin: "round" as const, paintOrder: "stroke" as const };

/** har biri 100 × 100 maydonda, markazi (50, 50) */
function Art({ kind }: { kind: ActionOf<"sticker">["kind"] }) {
  switch (kind) {
    case "star":
      return (
        <g>
          <path d="M50 6 L62 36 L94 38 L69 58 L78 90 L50 72 L22 90 L31 58 L6 38 L38 36 Z" fill="#FFC531" {...OUT} />
          <path d="M50 18 L58 39 L80 41" fill="none" stroke="#FFE38A" strokeWidth={5} strokeLinecap="round" />
          <circle cx="40" cy="54" r="4" fill="#7A3A10" />
          <circle cx="60" cy="54" r="4" fill="#7A3A10" />
          <path d="M42 64 Q50 71 58 64" stroke="#7A3A10" strokeWidth={4} fill="none" strokeLinecap="round" />
        </g>
      );
    case "check":
      return (
        <g>
          <circle cx="50" cy="50" r="42" fill="#22C38E" {...OUT} />
          <path d="M30 51 L44 65 L71 36" fill="none" stroke={W} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "warn":
      return (
        <g>
          <path d="M50 8 L94 86 L6 86 Z" fill="#FF6B4A" {...OUT} />
          <rect x="45" y="34" width="10" height="30" rx="5" fill={W} />
          <circle cx="50" cy="74" r="6" fill={W} />
        </g>
      );
    case "question":
      return (
        <g>
          <circle cx="50" cy="50" r="42" fill="#7C6CFF" {...OUT} />
          <path d="M37 40 Q37 26 50 26 Q63 26 63 38 Q63 47 52 52 L52 60" fill="none" stroke={W} strokeWidth={10} strokeLinecap="round" />
          <circle cx="52" cy="74" r="6.5" fill={W} />
        </g>
      );
    case "bulb":
      return (
        <g>
          <path d="M50 8 C72 8 84 26 80 44 C78 54 68 60 66 70 L34 70 C32 60 22 54 20 44 C16 26 28 8 50 8 Z" fill="#FFD84D" {...OUT} />
          <rect x="34" y="72" width="32" height="16" rx="6" fill="#8D97B5" {...OUT} strokeWidth={8} />
          <path d="M40 46 L46 56 L50 46 L54 56 L60 46" fill="none" stroke="#E89A00" strokeWidth={4} strokeLinejoin="round" />
          <path d="M33 30 Q38 20 48 18" stroke="#FFF4C2" strokeWidth={5} fill="none" strokeLinecap="round" />
        </g>
      );
    case "trophy":
      return (
        <g>
          <path d="M26 14 H74 V36 C74 54 62 64 50 64 C38 64 26 54 26 36 Z" fill="#FFC531" {...OUT} />
          <path d="M26 22 H12 C12 40 22 46 30 46 M74 22 H88 C88 40 78 46 70 46" fill="none" stroke="#FFC531" strokeWidth={7} />
          <rect x="44" y="62" width="12" height="14" fill="#E39A12" />
          <rect x="30" y="76" width="40" height="12" rx="4" fill="#B86B1E" {...OUT} strokeWidth={8} />
          <path d="M50 24 L54 33 L63 34 L56 40 L58 49 L50 44 L42 49 L44 40 L37 34 L46 33 Z" fill="#FFF0B3" />
        </g>
      );
    case "heart":
      return (
        <path d="M50 88 C20 66 8 50 8 32 C8 18 19 10 30 10 C40 10 46 16 50 24 C54 16 60 10 70 10 C81 10 92 18 92 32 C92 50 80 66 50 88 Z" fill="#FF4F7B" {...OUT} />
      );
    case "zor":
      return (
        <g>
          <path d="M50 4 L58 18 L74 12 L74 28 L90 32 L80 46 L92 58 L76 64 L76 80 L60 76 L50 92 L40 76 L24 80 L24 64 L8 58 L20 46 L10 32 L26 28 L26 12 L42 18 Z" fill="#F2600C" {...OUT} />
          <text x="50" y="57" textAnchor="middle" fontFamily="Caveat, cursive" fontWeight={700} fontSize={30} fill={W}>
            Zoʻr!
          </text>
        </g>
      );
  }
}

export function Sticker({ a, live }: PrimitiveProps<ActionOf<"sticker">>) {
  const reduce = useReduce();
  const size = u(a.size ?? 2);
  const [x, y] = [u(a.at[0]), u(a.at[1])];
  const rot = a.rotate ?? -8;
  const anim = live && !reduce;
  return (
    <g transform={`translate(${x} ${y})`}>
      {anim &&
        Array.from({ length: 10 }, (_, i) => {
          const ang = (i / 10) * Math.PI * 2;
          const d = size * 0.95;
          return (
            <motion.circle
              key={i}
              r={i % 2 ? 4 : 6}
              fill={i % 3 === 0 ? "#FFC531" : i % 3 === 1 ? "#F2600C" : "#7CC4FF"}
              initial={{ cx: 0, cy: 0, opacity: 1 }}
              animate={{ cx: Math.cos(ang) * d, cy: Math.sin(ang) * d, opacity: 0 }}
              transition={{ duration: 0.7, delay: 0.12, ease: "easeOut" }}
            />
          );
        })}
      <motion.g
        initial={anim ? { scale: 0, rotate: rot - 40 } : live ? { opacity: 0 } : false}
        animate={{ scale: 1, rotate: rot, opacity: 1 }}
        transition={anim ? { type: "spring", stiffness: 380, damping: 14 } : { duration: 0.3 }}
      >
        <g transform={`translate(${-size / 2} ${-size / 2}) scale(${size / 100})`} filter="url(#sticker-shadow)">
          <Art kind={a.kind} />
        </g>
      </motion.g>
    </g>
  );
}
