import * as DM from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "./cn";

export function Menu({
  trigger,
  items,
  label,
  align = "end",
  header,
}: {
  trigger: ReactNode;
  label?: string;
  align?: "start" | "end" | "center";
  header?: ReactNode;
  items: { key: string; label: ReactNode; icon?: ReactNode; onSelect: () => void; active?: boolean; danger?: boolean }[];
}) {
  return (
    <DM.Root>
      <DM.Trigger asChild aria-label={label}>
        {trigger}
      </DM.Trigger>
      <DM.Portal>
        <DM.Content
          align={align}
          sideOffset={8}
          className="z-[60] min-w-52 rounded-[16px] border border-border bg-surface p-1.5 shadow-soft-lg data-[state=open]:animate-[fadeIn_120ms_ease-out]"
        >
          {header && <div className="px-3 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wide text-muted">{header}</div>}
          {items.map((it) => (
            <DM.Item
              key={it.key}
              onSelect={it.onSelect}
              className={cn(
                "flex h-11 cursor-pointer select-none items-center gap-2.5 rounded-[10px] px-3 text-sm font-medium outline-none data-[highlighted]:bg-surface-2",
                it.danger && "text-ember-ink",
              )}
            >
              {it.icon && <span className="text-muted">{it.icon}</span>}
              <span className="flex-1">{it.label}</span>
              {it.active && <Check className="size-4 text-primary" />}
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
