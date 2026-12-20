import * as RTip from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

export const TooltipProvider = RTip.Provider;

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <RTip.Root delayDuration={250}>
      <RTip.Trigger asChild>{children}</RTip.Trigger>
      <RTip.Portal>
        <RTip.Content
          side={side}
          sideOffset={8}
          className="z-[60] rounded-[10px] bg-text px-2.5 py-1.5 text-xs font-medium text-bg shadow-soft-lg"
        >
          {content}
        </RTip.Content>
      </RTip.Portal>
    </RTip.Root>
  );
}
