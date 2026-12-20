import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "fire" | "soft" | "success";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary-fill text-on-primary hover:brightness-110 shadow-soft-sm",
  fire: "bg-cta text-on-primary shadow-[0_8px_20px_-6px_rgba(226,70,42,0.55)] hover:brightness-110",
  secondary: "bg-surface text-text border border-border hover:bg-surface-2 shadow-soft-sm",
  soft: "bg-primary-soft text-primary-ink hover:brightness-[0.97]",
  ghost: "bg-transparent text-text hover:bg-surface-2",
  danger: "bg-ember-soft text-ember-ink hover:brightness-[0.97]",
  success: "bg-success text-white dark:text-[#10241a] hover:brightness-110",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-11 px-3.5 text-sm gap-1.5 rounded-[12px] min-w-11",
  md: "h-12 px-5 text-[15px] gap-2 rounded-[var(--radius-btn)]",
  lg: "h-14 px-6 text-base gap-2.5 rounded-[16px]",
  icon: "h-11 w-11 rounded-[12px] justify-center",
};

type Props = Omit<HTMLMotionProps<"button">, "children"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  children?: ReactNode;
  block?: boolean;
  type?: ButtonHTMLAttributes<HTMLButtonElement>["type"];
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = "primary", size = "md", loading, icon, iconRight, children, className, disabled, block, type = "button", ...rest },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <motion.button
      ref={ref}
      type={type}
      whileHover={isDisabled ? undefined : { y: -1 }}
      whileTap={isDisabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "relative inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[filter,background-color] duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-[1.1em] animate-spin" aria-hidden /> : icon}
      {children}
      {iconRight}
    </motion.button>
  );
});
