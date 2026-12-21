import * as RT from "@radix-ui/react-tabs";
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { cn } from "./cn";

export function Tabs({
  value,
  onValueChange,
  items,
  className,
  children,
}: {
  value: string;
  onValueChange: (v: string) => void;
  items: { value: string; label: ReactNode; count?: number }[];
  className?: string;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <RT.Root value={value} onValueChange={onValueChange} className={className}>
      <RT.List className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto rounded-[16px] bg-surface-2 p-1">
        {items.map((it) => (
          <RT.Trigger
            key={it.value}
            value={it.value}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-2 rounded-[12px] px-4 text-sm font-semibold transition-colors",
              value === it.value ? "text-text" : "text-muted hover:text-text",
            )}
          >
            {value === it.value && (
              <motion.span
                layoutId={`tab-${id}`}
                className="absolute inset-0 rounded-[12px] bg-surface shadow-soft-sm"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{it.label}</span>
            {it.count !== undefined && (
              <span className="relative rounded-full bg-primary-soft px-1.5 text-[11px] text-primary-ink tnum">{it.count}</span>
            )}
          </RT.Trigger>
        ))}
      </RT.List>
      {children}
    </RT.Root>
  );
}

export const TabPanel = RT.Content;

/** Ikki-uch variantli almashtirgich (Oylik / Yillik kabi) */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  className?: string;
  label: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex max-w-full rounded-[16px] bg-surface-2 p-1 sm:inline-flex", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            // min-w-0 + tor telefonda kichikroq padding/shrift: segmentlar konteynerdan chiqib ketmaydi
            "relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[12px] px-1.5 text-[13px] font-semibold min-[380px]:px-3 min-[380px]:text-sm sm:flex-none sm:px-4",
            value === o.value ? "text-text" : "text-muted hover:text-text",
            o.disabled && "cursor-not-allowed opacity-40 hover:text-muted",
          )}
        >
          {value === o.value && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[12px] bg-surface shadow-soft-sm" transition={{ type: "spring", stiffness: 500, damping: 38 }} />
          )}
          <span className="relative flex items-center gap-2">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
