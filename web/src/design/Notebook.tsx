/**
 * Daftar surati oʻrniga: katakli fonda qoʻlda yozilgan misollarga oʻxshash SVG.
 * Seed boʻyicha har xil koʻrinadi. Haqiqiy suratlar ishlatilmaydi.
 */

export type Mark = "correct" | "incorrect" | "uncertain" | "missing";

function rng(seed: number) {
  let s = seed % 2147483647 || 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export interface NotebookLine {
  label: string; // "1."
  work: string; // "3/4 + 1/8 = 7/8"
  mark?: Mark;
}

/** Tekshirilgan misollardan daftar qatorlarini yasaydi */
export function notebookLines(problems: { problem_number: string; student_steps: string[]; status: Mark }[]): NotebookLine[] {
  return problems.map((p) => ({ label: `${p.problem_number}.`, work: p.student_steps[0] ?? "", mark: p.status }));
}

export function NotebookSvg({
  lines,
  seed = 1,
  className,
  firstErrorIndex,
  showMarks = true,
  title,
}: {
  lines: NotebookLine[];
  seed?: number;
  className?: string;
  firstErrorIndex?: number;
  showMarks?: boolean;
  title?: string;
}) {
  const r = rng(seed);
  const h = 70 + lines.length * 56;
  return (
    <svg viewBox={`0 0 360 ${h}`} className={className} role="img" aria-label={title ?? "Daftar sahifasi"}>
      <defs>
        <pattern id={`grid-${seed}`} width="14" height="14" patternUnits="userSpaceOnUse">
          <path d="M14 0H0V14" fill="none" stroke="var(--notebook-line)" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="360" height={h} fill="var(--notebook-paper)" />
      <rect width="360" height={h} fill={`url(#grid-${seed})`} />
      <line x1="44" y1="0" x2="44" y2={h} stroke="#E88" strokeWidth="1.2" opacity="0.7" />
      <text x="60" y="36" fontFamily="'Segoe Print','Comic Sans MS',cursive" fontSize="17" fill="var(--notebook-ink)" transform={`rotate(${(r() - 0.5) * 1.5} 60 36)`}>
        {title ?? "Uy ishi"}
      </text>
      {lines.map((ln, i) => {
        const y = 82 + i * 56;
        const tilt = (r() - 0.5) * 2.2;
        const x = 56 + r() * 6;
        const isFirstErr = firstErrorIndex === i;
        return (
          <g key={i}>
            {isFirstErr && <rect x="50" y={y - 26} width="236" height="38" rx="8" fill="#D93B26" opacity="0.12" stroke="#D93B26" strokeOpacity="0.5" strokeDasharray="4 3" />}
            <text x={x} y={y} fontFamily="'Segoe Print','Comic Sans MS',cursive" fontSize="19" fill="var(--notebook-ink)" transform={`rotate(${tilt} ${x} ${y})`}>
              <tspan fontWeight="700">{ln.label}</tspan> {ln.work}
            </text>
            {showMarks && ln.mark && <MarkGlyph mark={ln.mark} x={316} y={y - 8} />}
          </g>
        );
      })}
    </svg>
  );
}

function MarkGlyph({ mark, x, y }: { mark: Mark; x: number; y: number }) {
  if (mark === "correct")
    return <path d={`M${x - 11} ${y} l7 8 l15 -17`} stroke="#2F9A68" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  if (mark === "incorrect")
    return (
      <g stroke="#D93B26" strokeWidth="4" strokeLinecap="round">
        <line x1={x - 9} y1={y - 9} x2={x + 9} y2={y + 9} />
        <line x1={x + 9} y1={y - 9} x2={x - 9} y2={y + 9} />
      </g>
    );
  if (mark === "uncertain")
    return (
      <g>
        <circle cx={x} cy={y} r="13" fill="#F5A524" opacity="0.2" />
        <text x={x} y={y + 7} textAnchor="middle" fontFamily="Unbounded" fontWeight="700" fontSize="18" fill="#C77A00">?</text>
      </g>
    );
  return <line x1={x - 10} y1={y} x2={x + 10} y2={y} stroke="#7A6150" strokeWidth="4" strokeLinecap="round" />;
}

/** Bitta misolning kesilgan surati (navbat kartalari uchun) */
export function CropSvg({ text, seed = 1, className }: { text: string; seed?: number; className?: string }) {
  const r = rng(seed);
  const tilt = (r() - 0.5) * 4;
  return (
    <svg viewBox="0 0 320 96" className={className} role="img" aria-label={text}>
      <defs>
        <pattern id={`cg-${seed}`} width="14" height="14" patternUnits="userSpaceOnUse">
          <path d="M14 0H0V14" fill="none" stroke="var(--notebook-line)" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="320" height="96" fill="var(--notebook-paper)" />
      <rect width="320" height="96" fill={`url(#cg-${seed})`} />
      <text x="20" y="58" fontFamily="'Segoe Print','Comic Sans MS',cursive" fontSize="24" fill="var(--notebook-ink)" transform={`rotate(${tilt} 20 58)`} opacity={0.75 + r() * 0.25}>
        {text}
      </text>
      <rect x="0" y="0" width="320" height="96" fill="url(#cg-${seed})" opacity="0" />
    </svg>
  );
}

/** Darslik sahifasi (vazifa yaratishdagi yuklangan surat namunasi) */
export function TextbookSvg({ className, seed = 3 }: { className?: string; seed?: number }) {
  const r = rng(seed);
  return (
    <svg viewBox="0 0 300 380" className={className} role="img" aria-label="Darslik sahifasi">
      <rect width="300" height="380" rx="6" fill="#FBF7EE" />
      <rect x="20" y="22" width="150" height="12" rx="3" fill="#2A1C13" opacity="0.75" />
      <rect x="20" y="42" width="260" height="6" rx="3" fill="#2A1C13" opacity="0.2" />
      <rect x="20" y="54" width="230" height="6" rx="3" fill="#2A1C13" opacity="0.2" />
      {Array.from({ length: 7 }).map((_, i) => (
        <g key={i}>
          <rect x="20" y={82 + i * 40} width="22" height="14" rx="3" fill="#F2600C" opacity="0.8" />
          <rect x="50" y={84 + i * 40} width={140 + r() * 90} height="8" rx="4" fill="#2A1C13" opacity="0.55" />
          <rect x="50" y={98 + i * 40} width={80 + r() * 100} height="6" rx="3" fill="#2A1C13" opacity="0.2" />
        </g>
      ))}
    </svg>
  );
}
