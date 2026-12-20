import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { t } from "@/i18n";

export type Mood = "happy" | "thinking" | "victory" | "sleepy";

/**
 * Uchqun — SmartCheck maskoti: kichik yumaloq olov uchquni.
 * Oddiy shakllardan chizilgan original SVG.
 */
export function Uchqun({
  mood = "happy",
  size = 96,
  animate = true,
  className,
}: {
  mood?: Mood;
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const live = animate && !reduce;

  const bodyAnim =
    mood === "victory"
      ? { y: [0, -14, 0, -6, 0], rotate: [0, -4, 4, 0, 0] }
      : mood === "sleepy"
        ? { scaleY: [1, 0.97, 1], y: [0, 1.5, 0] }
        : { y: [0, -3, 0] };
  const bodyDur = mood === "victory" ? 1.1 : mood === "sleepy" ? 3.2 : 2.4;

  return (
    <motion.svg
      viewBox="0 0 120 130"
      width={size}
      height={(size * 130) / 120}
      className={className}
      role="img"
      aria-label={t.mascot[mood]}
      initial={false}
    >
      <defs>
        <radialGradient id={`b-${uid}`} cx="45%" cy="60%" r="65%">
          <stop offset="0%" stopColor="#FFD08A" />
          <stop offset="45%" stopColor="#FF9A3D" />
          <stop offset="100%" stopColor="#E8472A" />
        </radialGradient>
        <radialGradient id={`g-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFB45C" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#FFB45C" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* yorugʻlik halqasi */}
      <motion.circle
        cx="60"
        cy="76"
        r="54"
        fill={`url(#g-${uid})`}
        animate={live ? { scale: [1, 1.06, 1], opacity: [0.8, 1, 0.8] } : undefined}
        transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        style={{ transformOrigin: "60px 76px" }}
      />

      {/* soya */}
      <ellipse cx="60" cy="124" rx="24" ry="4" fill="#7A3B12" opacity="0.14" />

      <motion.g
        animate={live ? bodyAnim : undefined}
        transition={{ duration: bodyDur, repeat: Infinity, ease: "easeInOut", repeatDelay: mood === "victory" ? 0.6 : 0 }}
        style={{ transformOrigin: "60px 118px" }}
      >
        {/* tana: yumaloq uchqun, tepasi olov tili */}
        <path
          d="M60 10 C66 24 76 30 84 40 C96 54 100 66 98 80 C95 103 79 118 60 118 C41 118 25 103 22 80 C20 64 28 52 38 44 C40 54 46 58 50 58 C47 44 52 26 60 10 Z"
          fill={`url(#b-${uid})`}
        />
        {/* ichki yorugʻlik */}
        <path d="M60 46 C66 58 76 64 76 82 C76 96 69 104 60 104 C51 104 44 96 44 84 C44 72 54 64 60 46 Z" fill="#FFE2B0" opacity="0.55" />
        {/* yonoqlar */}
        <circle cx="40" cy="88" r="6" fill="#FF6A52" opacity="0.35" />
        <circle cx="80" cy="88" r="6" fill="#FF6A52" opacity="0.35" />

        {/* koʻzlar */}
        {mood === "sleepy" ? (
          <g stroke="#3A1E10" strokeWidth="3.2" strokeLinecap="round" fill="none">
            <path d="M42 78 Q48 82 54 78" />
            <path d="M66 78 Q72 82 78 78" />
          </g>
        ) : mood === "victory" ? (
          <g stroke="#3A1E10" strokeWidth="3.4" strokeLinecap="round" fill="none">
            <path d="M42 80 Q48 72 54 80" />
            <path d="M66 80 Q72 72 78 80" />
          </g>
        ) : (
          <motion.g
            animate={live ? { scaleY: [1, 1, 0.1, 1, 1] } : undefined}
            transition={{ duration: 4, repeat: Infinity, times: [0, 0.46, 0.5, 0.54, 1] }}
            style={{ transformOrigin: "60px 78px" }}
          >
            <ellipse cx={mood === "thinking" ? 50 : 48} cy={mood === "thinking" ? 75 : 77} rx="5" ry="6.5" fill="#3A1E10" />
            <ellipse cx={mood === "thinking" ? 74 : 72} cy={mood === "thinking" ? 75 : 77} rx="5" ry="6.5" fill="#3A1E10" />
            <circle cx={mood === "thinking" ? 52 : 50} cy={mood === "thinking" ? 72 : 74} r="1.8" fill="#fff" />
            <circle cx={mood === "thinking" ? 76 : 74} cy={mood === "thinking" ? 72 : 74} r="1.8" fill="#fff" />
          </motion.g>
        )}

        {/* ogʻiz */}
        {mood === "happy" && <path d="M52 92 Q60 99 68 92" stroke="#3A1E10" strokeWidth="3" strokeLinecap="round" fill="none" />}
        {mood === "victory" && <path d="M50 90 Q60 104 70 90 Z" fill="#3A1E10" />}
        {mood === "thinking" && <path d="M54 95 Q60 92 67 95" stroke="#3A1E10" strokeWidth="3" strokeLinecap="round" fill="none" />}
        {mood === "sleepy" && <ellipse cx="60" cy="94" rx="3.5" ry="2.5" fill="#3A1E10" />}
      </motion.g>

      {/* kayfiyat detallari */}
      {mood === "thinking" && (
        <g fill="var(--text-muted, #7A6150)">
          <motion.circle cx="98" cy="40" r="3" animate={live ? { opacity: [0.2, 1, 0.2] } : undefined} transition={{ duration: 1.2, repeat: Infinity }} />
          <motion.circle cx="106" cy="30" r="4" animate={live ? { opacity: [0.2, 1, 0.2] } : undefined} transition={{ duration: 1.2, repeat: Infinity, delay: 0.2 }} />
          <motion.circle cx="114" cy="18" r="5" animate={live ? { opacity: [0.2, 1, 0.2] } : undefined} transition={{ duration: 1.2, repeat: Infinity, delay: 0.4 }} />
        </g>
      )}
      {mood === "sleepy" && (
        <motion.text
          x="92"
          y="36"
          fontFamily="Unbounded, sans-serif"
          fontWeight="700"
          fontSize="16"
          fill="var(--text-muted, #7A6150)"
          animate={live ? { y: [36, 26, 36], opacity: [0.4, 1, 0.4] } : undefined}
          transition={{ duration: 3, repeat: Infinity }}
        >
          z
        </motion.text>
      )}
      {mood === "victory" &&
        [
          [18, 30, "#F5A524"],
          [102, 26, "#FF6A52"],
          [12, 70, "#2F9A68"],
          [108, 66, "#F5A524"],
        ].map(([x, y, c], i) => (
          <motion.path
            key={i}
            d={`M${x} ${Number(y) - 6} L${Number(x) + 2} ${Number(y) - 2} L${Number(x) + 6} ${y} L${Number(x) + 2} ${Number(y) + 2} L${x} ${Number(y) + 6} L${Number(x) - 2} ${Number(y) + 2} L${Number(x) - 6} ${y} L${Number(x) - 2} ${Number(y) - 2} Z`}
            fill={String(c)}
            animate={live ? { scale: [0, 1.2, 0], opacity: [0, 1, 0] } : undefined}
            transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.25 }}
            style={{ transformOrigin: `${x}px ${y}px` }}
          />
        ))}
    </motion.svg>
  );
}

/** Kichik olov ikonkasi (streak uchun) */
export function FlameIcon({ size = 20, lit = true, className }: { size?: number; lit?: boolean; className?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden>
      <defs>
        <linearGradient id={`f-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lit ? "#FFB347" : "#C9B5A3"} />
          <stop offset="100%" stopColor={lit ? "#E2462A" : "#9C8573"} />
        </linearGradient>
      </defs>
      <path
        className={lit ? "flicker" : undefined}
        d="M12 2c1 3 4 4.5 5.5 7.5 1.6 3.2.8 7.2-2 9.3-1.1.8-2.3 1.2-3.5 1.2s-2.4-.4-3.5-1.2c-2.8-2.1-3.6-6-2-9.3.6-1.2 1.4-2 2.2-2.8.2 1.5 1 2.4 1.8 2.6-.6-2.6.4-5.3 1.5-7.3z"
        fill={`url(#f-${uid})`}
      />
      <path d="M12 12c.8 1.4 2.2 2.2 2.2 4 0 1.3-1 2.4-2.2 2.4S9.8 17.3 9.8 16c0-1.6 1.4-2.6 2.2-4z" fill={lit ? "#FFE2B0" : "#E5D7CA"} />
    </svg>
  );
}
