import { motion, useReducedMotion, type Variants } from "motion/react";
import type { ReactNode } from "react";

/** Sahifa oʻtishi: yengil fade + 8px siljish */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: reduce ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

const list: Variants = { show: { transition: { staggerChildren: 0.03 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 400, damping: 32 } },
};

/** Roʻyxat elementlari ketma-ket chiqadi (30 ms) */
export function Stagger({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "ul" }) {
  const C = as === "ul" ? motion.ul : motion.div;
  return (
    <C className={className} variants={list} initial="hidden" animate="show">
      {children}
    </C>
  );
}

export function StaggerItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const C = as === "li" ? motion.li : motion.div;
  return (
    <C className={className} variants={item}>
      {children}
    </C>
  );
}
