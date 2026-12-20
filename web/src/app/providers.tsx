import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { TooltipProvider } from "@/design/ui/Tooltip";
import { Toaster } from "@/design/ui/Toast";
import { UpdatePrompt } from "./UpdatePrompt";
import { applyTheme, useUi } from "./store";

import { queryClient } from "./queryClient";

function ThemeSync() {
  const theme = useUi((s) => s.theme);
  const first = useRef(true);
  useEffect(() => {
    applyTheme(theme, !first.current);
    first.current = false;
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system", true);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <ThemeSync />
          {children}
          <Toaster />
          <UpdatePrompt />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
