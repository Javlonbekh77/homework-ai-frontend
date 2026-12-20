import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";

/** Raqam 0 dan sanab chiqadi. */
export function CountUp({
  to,
  decimals = 0,
  duration = 1.1,
  format,
  className,
}: {
  to: number;
  decimals?: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [val, setVal] = useState(reduce ? to : 0);

  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setVal(to);
      return;
    }
    const controls = animate(0, to, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setVal(v),
    });
    return () => controls.stop();
  }, [inView, to, duration, reduce]);

  const fmt = (n: number) =>
    format ? format(n) : n.toLocaleString("uz-UZ", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace(/,/g, " ");
  // Yakuniy qiymat kengligi oldindan band qilinadi: sanash paytida matn qatorga koʻchmaydi (CLS yoʻq)
  return (
    <span ref={ref} className={`relative inline-block tnum ${className ?? ""}`}>
      <span className="invisible" aria-hidden>{fmt(to)}</span>
      <span className="absolute inset-0 text-right">{fmt(val)}</span>
    </span>
  );
}
