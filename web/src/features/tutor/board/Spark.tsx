/**
 * Uchqun doskada: olov uchquni, ikki koʻz, kichik ogʻiz. Doim yengil tebranadi va koʻz qisadi.
 * Joy oʻzgarsa — egri yoʻl boʻylab uchadi, orqasida uchqun izi qoladi.
 * Kayfiyatlar: idle, thinking, pointing, wow, happy.
 */
import { useEffect, useId, useRef, useState } from "react";
import { motion, useTransform } from "motion/react";
import { mouth } from "../talk";
import type { Mood, Pt } from "../scenario";
import { u } from "./engine";

const SIZE = 92; // doska birliklarida (≈ 1,85 katak)

/** gapirayotgan ogʻiz: ochilib-yopiladi, ichida til koʻrinadi */
function TalkMouth({ cy = 94, wide = 1 }: { cy?: number; wide?: number }) {
  // asos: 8×8 ellips; ochilishi scale bilan (motion qiymatlari style orqali)
  const sy = useTransform(mouth, (m) => (0.8 + m * 7.5) / 8);
  const sx = useTransform(mouth, (m) => ((5.5 + m * 2.5) * wide) / 8);
  const ty = useTransform(mouth, (m) => Math.max(0, m * 4 - 1) / 4);
  const op = useTransform(mouth, (m) => (m > 0.02 ? 1 : 0));
  return (
    <motion.g style={{ opacity: op }}>
      <motion.ellipse cx={60} cy={cy} rx={8} ry={8} fill="#3A1E10" style={{ scaleX: sx, scaleY: sy, transformBox: "fill-box", transformOrigin: "center" }} />
      <motion.ellipse cx={60} cy={cy + 4} rx={4} ry={4} fill="#FF6A52" style={{ scaleY: ty, transformBox: "fill-box", transformOrigin: "center" }} />
    </motion.g>
  );
}

/** jim turgandagi ogʻiz: gapirganda yashirinadi */
function Quiet({ children }: { children: React.ReactNode }) {
  const op = useTransform(mouth, (m) => (m > 0.02 ? 0 : 1));
  return <motion.g style={{ opacity: op }}>{children}</motion.g>;
}

function Face({ mood, look }: { mood: Mood; look: number }) {
  const ex = look * 2.2; // koʻz qorachigʻi qarash tomonga
  if (mood === "happy")
    return (
      <g stroke="#3A1E10" strokeWidth={3.4} strokeLinecap="round" fill="none">
        <path d="M42 77 Q48 70 54 77" />
        <path d="M66 77 Q72 70 78 77" />
        <Quiet>
          <path d="M49 90 Q60 101 71 90" />
        </Quiet>
        <TalkMouth cy={93} wide={1.15} />
      </g>
    );
  if (mood === "wow")
    return (
      <g>
        <circle cx={48 + ex} cy={75} r={7.5} fill="#3A1E10" />
        <circle cx={72 + ex} cy={75} r={7.5} fill="#3A1E10" />
        <circle cx={50 + ex} cy={72} r={2.4} fill="#fff" />
        <circle cx={74 + ex} cy={72} r={2.4} fill="#fff" />
        <Quiet>
          <ellipse cx={60} cy={95} rx={5} ry={6} fill="#3A1E10" />
        </Quiet>
        <TalkMouth cy={95} />
      </g>
    );
  const up = mood === "thinking" ? -3 : 0;
  return (
    <g>
      <motion.g animate={{ scaleY: [1, 1, 0.1, 1, 1] }} transition={{ duration: 3.6, repeat: Infinity, times: [0, 0.46, 0.5, 0.54, 1] }} style={{ transformOrigin: "60px 76px" }}>
        <ellipse cx={48 + ex} cy={77 + up} rx={5.2} ry={6.6} fill="#3A1E10" />
        <ellipse cx={72 + ex} cy={77 + up} rx={5.2} ry={6.6} fill="#3A1E10" />
        <circle cx={50 + ex} cy={74 + up} r={1.9} fill="#fff" />
        <circle cx={74 + ex} cy={74 + up} r={1.9} fill="#fff" />
      </motion.g>
      <Quiet>
        {mood === "thinking" ? (
          <path d="M53 95 Q61 97 67 92" stroke="#3A1E10" strokeWidth={3} strokeLinecap="round" fill="none" />
        ) : mood === "pointing" ? (
          <path d="M52 91 Q60 97 68 91" stroke="#3A1E10" strokeWidth={3} strokeLinecap="round" fill="none" />
        ) : (
          <path d="M54 92 Q60 96 66 92" stroke="#3A1E10" strokeWidth={3} strokeLinecap="round" fill="none" />
        )}
      </Quiet>
      <TalkMouth />
    </g>
  );
}

export function Spark({ to, mood, lookAt, reduce, instant }: { to: Pt; mood: Mood; lookAt?: [number, number]; reduce: boolean; instant: boolean }) {
  const uid = useId().replace(/:/g, "");
  const [x, y] = [u(to[0]), u(to[1])];
  const prev = useRef<[number, number]>([x, y]);
  const [trail, setTrail] = useState<{ id: number; pts: [number, number][] } | null>(null);

  // egri yoʻl: oraliq nuqta yuqoriga koʻtariladi
  const [px, py] = prev.current;
  const moving = px !== x || py !== y;
  const dist = Math.hypot(x - px, y - py);
  const mx = (px + x) / 2;
  const my = Math.min(py, y) - Math.min(140, dist * 0.35);
  const fly = moving && !instant && !reduce;

  useEffect(() => {
    if (fly) setTrail({ id: Date.now(), pts: [[px, py], [mx, my], [x, y]] });
    prev.current = [x, y];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y]);

  const look = lookAt ? Math.max(-1, Math.min(1, (lookAt[0] - x) / 200)) : 0;
  const tilt = mood === "pointing" && lookAt ? Math.max(-18, Math.min(18, (lookAt[0] - x) / 12)) : 0;

  return (
    <g pointerEvents="none">
      {/* uchqun izi */}
      {trail && (
        <g key={trail.id}>
          {Array.from({ length: 7 }, (_, i) => (
            <motion.circle
              key={i}
              r={6 - i * 0.6}
              fill={i % 2 ? "#F5A524" : "#F2600C"}
              initial={{ cx: trail.pts[0][0], cy: trail.pts[0][1], opacity: 0 }}
              animate={{ cx: trail.pts.map((p) => p[0]), cy: trail.pts.map((p) => p[1]), opacity: [0, 0.9, 0] }}
              transition={{ duration: 0.9, delay: 0.05 + i * 0.05, ease: "easeInOut" }}
            />
          ))}
        </g>
      )}
      <motion.g
        initial={false}
        animate={fly ? { x: [px, mx, x], y: [py, my, y] } : { x, y }}
        transition={fly ? { duration: 0.9, ease: "easeInOut", times: [0, 0.5, 1] } : reduce && moving ? { duration: 0.25 } : { duration: 0 }}
      >
        {/* sakrash (reduced-motion) yoki tebranish */}
        <motion.g
          animate={mood === "happy" ? { y: [0, -14, 0, -6, 0] } : { y: [0, -4, 0] }}
          transition={{ duration: mood === "happy" ? 1.1 : 2.4, repeat: Infinity, ease: "easeInOut", repeatDelay: mood === "happy" ? 0.5 : 0 }}
        >
          <g transform={`translate(${-SIZE / 2} ${-SIZE / 2}) scale(${SIZE / 120})`}>
            <defs>
              <radialGradient id={`sb-${uid}`} cx="45%" cy="60%" r="65%">
                <stop offset="0%" stopColor="#FFD08A" />
                <stop offset="45%" stopColor="#FF9A3D" />
                <stop offset="100%" stopColor="#E8472A" />
              </radialGradient>
              <radialGradient id={`sg-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFB45C" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#FFB45C" stopOpacity="0" />
              </radialGradient>
            </defs>
            <motion.circle cx="60" cy="74" r="62" fill={`url(#sg-${uid})`} animate={{ scale: [1, 1.12, 1], opacity: [0.7, 1, 0.7] }} transition={{ duration: 2, repeat: Infinity }} style={{ transformOrigin: "60px 74px" }} />
            <motion.g animate={{ rotate: tilt }} transition={{ type: "spring", stiffness: 120, damping: 12 }} style={{ transformOrigin: "60px 110px" }}>
              <motion.path
                d="M60 10 C66 24 76 30 84 40 C96 54 100 66 98 80 C95 103 79 118 60 118 C41 118 25 103 22 80 C20 64 28 52 38 44 C40 54 46 58 50 58 C47 44 52 26 60 10 Z"
                fill={`url(#sb-${uid})`}
                animate={{ scaleY: [1, 1.04, 0.98, 1] }}
                transition={{ duration: 0.9, repeat: Infinity }}
                style={{ transformOrigin: "60px 118px" }}
              />
              <path d="M60 46 C66 58 76 64 76 82 C76 96 69 104 60 104 C51 104 44 96 44 84 C44 72 54 64 60 46 Z" fill="#FFE2B0" opacity="0.55" />
              <circle cx="40" cy="88" r="6" fill="#FF6A52" opacity="0.35" />
              <circle cx="80" cy="88" r="6" fill="#FF6A52" opacity="0.35" />
              <Face mood={mood} look={look} />
            </motion.g>
            {mood === "thinking" && (
              <g fill="var(--board-ink)">
                {[0, 1, 2].map((i) => (
                  <motion.circle key={i} cx={100 + i * 8} cy={38 - i * 10} r={3 + i} animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
                ))}
              </g>
            )}
            {mood === "wow" && (
              <motion.text x="98" y="30" fontFamily="Caveat, cursive" fontWeight={700} fontSize={34} fill="#F5A524" animate={{ scale: [0.8, 1.15, 1] }} transition={{ duration: 0.5 }}>
                !
              </motion.text>
            )}
            {mood === "happy" &&
              [
                [10, 30],
                [108, 26],
                [4, 74],
                [114, 70],
              ].map(([sx, sy], i) => (
                <motion.path
                  key={i}
                  d={`M${sx} ${sy - 7} L${sx + 2} ${sy - 2} L${sx + 7} ${sy} L${sx + 2} ${sy + 2} L${sx} ${sy + 7} L${sx - 2} ${sy + 2} L${sx - 7} ${sy} L${sx - 2} ${sy - 2} Z`}
                  fill={i % 2 ? "#F2600C" : "#F5A524"}
                  animate={{ scale: [0, 1.2, 0], opacity: [0, 1, 0] }}
                  transition={{ duration: 1.3, repeat: Infinity, delay: i * 0.25 }}
                  style={{ transformOrigin: `${sx}px ${sy}px` }}
                />
              ))}
          </g>
        </motion.g>
      </motion.g>
    </g>
  );
}
