import type { ReactNode } from "react";
import { cn } from "./cn";

export type Tone = "primary" | "ember" | "gold" | "success" | "info" | "neutral" | "violet";

const tones: Record<Tone, string> = {
  primary: "bg-primary-soft text-primary-ink",
  ember: "bg-ember-soft text-ember-ink",
  gold: "bg-gold-soft text-gold-ink",
  success: "bg-success-soft text-success-ink",
  info: "bg-info-soft text-info-ink",
  violet: "bg-violet-soft text-violet",
  neutral: "bg-surface-2 text-muted",
};

export function Badge({
  tone = "neutral",
  children,
  icon,
  className,
  size = "md",
}: {
  tone?: Tone;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold",
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** Tanlanadigan chip (filtrlar uchun), 44px balandlikdagi bosish maydoni bilan */
export function Chip({
  active,
  onClick,
  children,
  color,
  className,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-150",
        active ? "border-transparent bg-text text-bg" : "border-border bg-surface text-text hover:bg-surface-2",
        className,
      )}
    >
      {color && <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />}
      {children}
    </button>
  );
}
