import { memo, useMemo } from "react";
import { V1 } from "./layout";
import { blankOps, type BlankContent, type Op } from "./drawing";
import { pagePlan, type Paper, type PerSheet } from "./page";

const FONT = "Helvetica, Arial, sans-serif";

function OpsGroup({ ops }: { ops: Op[] }) {
  return (
    <>
      {ops.map((op, i) => {
        if (op.k === "rect") return <rect key={i} x={op.x} y={op.y} width={op.w} height={op.h} fill={op.fill} />;
        if (op.k === "circle") return <circle key={i} cx={op.cx} cy={op.cy} r={op.r} fill={op.fill ?? "none"} stroke={op.stroke} strokeWidth={op.sw} />;
        if (op.k === "line")
          return <line key={i} x1={op.x1} y1={op.y1} x2={op.x2} y2={op.y2} stroke={op.color} strokeWidth={op.sw} strokeDasharray={op.dash} />;
        return (
          <text key={i} x={op.x} y={op.y} fontSize={op.size} fontFamily={FONT} fontWeight={op.bold ? 700 : 400} fill={op.color} textAnchor={op.anchor}>
            {op.text}
          </text>
        );
      })}
    </>
  );
}

/** Bitta blank (jismoniy birlik: eni 1) */
export const BlankGroup = memo(function BlankGroup({ content }: { content: BlankContent }) {
  const ops = useMemo(() => blankOps(content).ops, [content]);
  return (
    <g>
      <rect x={0} y={0} width={V1.width} height={V1.height} fill="#fff" />
      <OpsGroup ops={ops} />
    </g>
  );
});

/** Bitta varaq: 1, 2 yoki 4 ta blank, qirqish chiziqlari bilan */
export function PageSvg({ blanks, paper, per, className, label }: { blanks: BlankContent[]; paper: Paper; per: PerSheet; className?: string; label: string }) {
  const plan = pagePlan(paper, per);
  return (
    <svg viewBox={`0 0 ${plan.w} ${plan.h}`} className={className} role="img" aria-label={label} style={{ background: "#fff" }}>
      {plan.cuts.map((c, i) => (
        <line key={i} x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke="#9A9A9A" strokeWidth={0.25} strokeDasharray="1.5 1.5" />
      ))}
      {blanks.slice(0, per).map((b, i) => {
        const cell = plan.cells[i];
        return (
          <g key={i} transform={`translate(${cell.x} ${cell.y}) scale(${cell.w})`}>
            <BlankGroup content={b} />
          </g>
        );
      })}
    </svg>
  );
}
