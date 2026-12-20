import { useId, type ReactNode } from "react";

/** 12+ original nishon: har biri oddiy shakllardan chizilgan medalyon. */

type Palette = [string, string, string]; // tashqi, ichki, glif

const palettes: Record<string, Palette> = {
  streak5: ["#FF8A3D", "#FFE4CF", "#E2462A"],
  fractions: ["#7B5CC4", "#ECE5FA", "#5B3FA6"],
  earlybird: ["#F5A524", "#FFF0CF", "#C77A00"],
  fearless: ["#2E7F86", "#DBEFF0", "#1E5E63"],
  perfect: ["#F5A524", "#FFF7E0", "#D98A00"],
  first: ["#2F9A68", "#DCF3E7", "#1E7A50"],
  practice100: ["#D93B26", "#FDE1DA", "#B12A18"],
  tutor: ["#5B8DEF", "#E3ECFD", "#2F62C9"],
  speed: ["#FF7A2E", "#FFE9D6", "#C2410C"],
  comeback: ["#2F9A68", "#E5F6EC", "#1E7A50"],
  equations: ["#2E7F86", "#E1F2F2", "#1E5E63"],
  marathon: ["#E2462A", "#FFE1D6", "#A8301C"],
  geometry: ["#7B5CC4", "#F0EAFB", "#5B3FA6"],
  percent: ["#C77A00", "#FFF0CF", "#8A5200"],
};

const glyphs: Record<string, (c: string) => ReactNode> = {
  streak5: (c) => (
    <g fill={c}>
      <path d="M40 18c2 6 9 9 11 16 2 7-2 14-11 14s-13-7-11-14c1-4 3-6 5-8 0 3 2 5 3 5-1-5 1-9 3-13z" />
      <text x="40" y="62" textAnchor="middle" fontFamily="Unbounded" fontWeight="700" fontSize="12">5</text>
    </g>
  ),
  fractions: (c) => (
    <g>
      <circle cx="40" cy="38" r="16" fill="none" stroke={c} strokeWidth="4" />
      <path d="M40 38 L40 22 A16 16 0 0 1 56 38 Z" fill={c} />
      <path d="M40 38 L56 38 A16 16 0 0 1 40 54 Z" fill={c} opacity="0.5" />
    </g>
  ),
  earlybird: (c) => (
    <g fill={c}>
      <path d="M22 50 H58" stroke={c} strokeWidth="4" strokeLinecap="round" />
      <path d="M28 50 A12 12 0 0 1 52 50 Z" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = Math.PI + (i * Math.PI) / 4;
        return <line key={i} x1={40 + Math.cos(a) * 17} y1={50 + Math.sin(a) * 17} x2={40 + Math.cos(a) * 23} y2={50 + Math.sin(a) * 23} stroke={c} strokeWidth="3.5" strokeLinecap="round" />;
      })}
    </g>
  ),
  fearless: (c) => (
    <g>
      <path d="M40 18 L56 24 V38 C56 48 49 55 40 58 C31 55 24 48 24 38 V24 Z" fill={c} />
      <path d="M32 38 L38 44 L49 32" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  perfect: (c) => <path d="M40 18 L46 32 L61 33 L49 43 L53 58 L40 50 L27 58 L31 43 L19 33 L34 32 Z" fill={c} />,
  first: (c) => (
    <g>
      <path d="M20 38 L58 22 L48 58 L38 44 Z" fill={c} />
      <path d="M38 44 L58 22" stroke="#fff" strokeWidth="2.5" />
    </g>
  ),
  practice100: (c) => (
    <g fill="none" stroke={c} strokeWidth="4">
      <circle cx="40" cy="40" r="18" />
      <circle cx="40" cy="40" r="10" />
      <circle cx="40" cy="40" r="3" fill={c} />
    </g>
  ),
  tutor: (c) => (
    <g>
      <path d="M22 26 h36 a4 4 0 0 1 4 4 v18 a4 4 0 0 1 -4 4 H38 l-9 8 v-8 h-7 a4 4 0 0 1 -4 -4 V30 a4 4 0 0 1 4 -4 z" fill={c} />
      <circle cx="31" cy="39" r="2.6" fill="#fff" />
      <circle cx="40" cy="39" r="2.6" fill="#fff" />
      <circle cx="49" cy="39" r="2.6" fill="#fff" />
    </g>
  ),
  speed: (c) => <path d="M44 16 L26 44 H38 L34 64 L54 34 H42 Z" fill={c} />,
  comeback: (c) => (
    <g fill="none" stroke={c} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 54 L34 40 L42 48 L58 28" />
      <path d="M48 28 H58 V38" />
    </g>
  ),
  equations: (c) => (
    <g fill={c} fontFamily="Unbounded" fontWeight="700" textAnchor="middle">
      <text x="40" y="46" fontSize="20">x=?</text>
    </g>
  ),
  marathon: (c) => (
    <g>
      <rect x="22" y="24" width="36" height="32" rx="6" fill={c} />
      <rect x="22" y="24" width="36" height="9" rx="4" fill="#000" opacity="0.18" />
      <text x="40" y="52" textAnchor="middle" fontFamily="Unbounded" fontWeight="700" fontSize="14" fill="#fff">30</text>
    </g>
  ),
  geometry: (c) => (
    <g>
      <path d="M40 18 L60 56 H20 Z" fill={c} />
      <path d="M40 30 L51 51 H29 Z" fill="#fff" opacity="0.35" />
    </g>
  ),
  percent: (c) => (
    <g fill={c}>
      <circle cx="30" cy="28" r="6" />
      <circle cx="50" cy="52" r="6" />
      <path d="M52 22 L28 58" stroke={c} strokeWidth="5" strokeLinecap="round" />
    </g>
  ),
};

export const BADGE_IDS = Object.keys(palettes);

export function BadgeArt({ id, earned = true, size = 72 }: { id: string; earned?: boolean; size?: number }) {
  const uid = useId().replace(/:/g, "");
  const [outer, inner, glyph] = palettes[id] ?? palettes.first;
  const draw = glyphs[id] ?? glyphs.first;
  return (
    <svg viewBox="0 0 80 80" width={size} height={size} aria-hidden style={{ filter: earned ? undefined : "grayscale(1)", opacity: earned ? 1 : 0.45 }}>
      <defs>
        <linearGradient id={`o-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={outer} />
          <stop offset="100%" stopColor={glyph} />
        </linearGradient>
      </defs>
      {/* yulduzsimon tishli chet */}
      <path
        d={Array.from({ length: 24 })
          .map((_, i) => {
            const a = (i / 24) * Math.PI * 2;
            const r = i % 2 ? 36 : 39;
            return `${i ? "L" : "M"}${(40 + Math.cos(a) * r).toFixed(2)},${(40 + Math.sin(a) * r).toFixed(2)}`;
          })
          .join(" ") + "Z"}
        fill={`url(#o-${uid})`}
      />
      <circle cx="40" cy="40" r="30" fill={inner} />
      <circle cx="40" cy="40" r="30" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.5" />
      <path d="M14 30 A28 28 0 0 1 54 14" stroke="#fff" strokeOpacity="0.5" strokeWidth="3" fill="none" strokeLinecap="round" />
      {draw(glyph)}
    </svg>
  );
}
