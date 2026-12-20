import * as RD from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { t } from "@/i18n";

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  side,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  side?: "left" | "right";
}) {
  const w = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }[size];
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <RD.Portal forceMount>
            <RD.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-[rgba(42,28,19,0.42)] backdrop-blur-[2px] dark:bg-[rgba(0,0,0,0.6)]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              />
            </RD.Overlay>
            <RD.Content asChild forceMount>
              {side ? (
                <motion.div
                  className={cn(
                    "fixed inset-y-0 z-50 flex w-[86vw] max-w-sm flex-col bg-surface shadow-soft-lg outline-none",
                    side === "left" ? "left-0 rounded-r-[24px]" : "right-0 rounded-l-[24px]",
                  )}
                  initial={{ x: side === "left" ? "-100%" : "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: side === "left" ? "-100%" : "100%" }}
                  transition={{ type: "spring", stiffness: 380, damping: 36 }}
                >
                  <div className="flex items-center justify-between border-b border-border p-4">
                    <RD.Title className="font-display text-base font-semibold">{title}</RD.Title>
                    <RD.Close className="grid size-11 place-items-center rounded-[12px] hover:bg-surface-2" aria-label={t.common.close}>
                      <X className="size-5" />
                    </RD.Close>
                  </div>
                  {description ? <RD.Description className="sr-only">{description}</RD.Description> : <RD.Description className="sr-only">{title}</RD.Description>}
                  <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
                </motion.div>
              ) : (
                <motion.div
                  className={cn(
                    "fixed z-50 flex max-h-[92dvh] w-full flex-col bg-surface shadow-soft-lg outline-none",
                    "inset-x-0 bottom-0 rounded-t-[28px] sm:inset-0 sm:m-auto sm:h-fit sm:rounded-[24px]",
                    w,
                  )}
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 40 }}
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                >
                  <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border sm:hidden" aria-hidden />
                  <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
                    <div>
                      <RD.Title className="font-display text-lg font-semibold leading-snug">{title}</RD.Title>
                      {description ? (
                        <RD.Description className="mt-1.5 text-sm text-muted">{description}</RD.Description>
                      ) : (
                        <RD.Description className="sr-only">{title}</RD.Description>
                      )}
                    </div>
                    <RD.Close className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-[12px] text-muted hover:bg-surface-2" aria-label={t.common.close}>
                      <X className="size-5" />
                    </RD.Close>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
                  {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-4 safe-bottom">{footer}</div>}
                </motion.div>
              )}
            </RD.Content>
          </RD.Portal>
        )}
      </AnimatePresence>
    </RD.Root>
  );
}
