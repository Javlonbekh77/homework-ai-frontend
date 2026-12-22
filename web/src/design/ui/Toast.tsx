import { create } from "zustand";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, AlertTriangle, Info, X, Flame } from "lucide-react";
import { useEffect } from "react";
import { t } from "@/i18n";
import { cn } from "./cn";

type ToastKind = "success" | "error" | "info" | "xp";
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  body?: string;
  onUndo?: () => void;
  /** qoʻshimcha tugma (masalan, "Natijani koʻrish") */
  action?: { label: string; run: () => void };
  duration: number;
}

interface ToastState {
  items: ToastItem[];
  push: (t: Omit<ToastItem, "id" | "duration"> & { duration?: number }) => void;
  dismiss: (id: number) => void;
}

let seq = 1;
export const useToasts = create<ToastState>((set) => ({
  items: [],
  push: (item) => set((s) => ({ items: [...s.items.slice(-3), { duration: item.action ? 12000 : item.onUndo ? 6000 : 3800, ...item, id: seq++ }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));

export const toast = {
  success: (title: string, opts?: { body?: string; onUndo?: () => void; action?: ToastItem["action"] }) => useToasts.getState().push({ kind: "success", title, ...opts }),
  error: (title: string, opts?: { body?: string }) => useToasts.getState().push({ kind: "error", title, ...opts }),
  info: (title: string, opts?: { body?: string; onUndo?: () => void }) => useToasts.getState().push({ kind: "info", title, ...opts }),
  xp: (title: string) => useToasts.getState().push({ kind: "xp", title }),
  demo: (body?: string) => useToasts.getState().push({ kind: "info", title: t.common.demoAction, body }),
};

const icons = {
  success: <CheckCircle2 className="size-5 text-success" />,
  error: <AlertTriangle className="size-5 text-ember" />,
  info: <Info className="size-5 text-info" />,
  xp: <Flame className="size-5 text-primary" />,
};

function ToastView({ item }: { item: ToastItem }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => {
    const h = window.setTimeout(() => dismiss(item.id), item.duration);
    return () => window.clearTimeout(h);
  }, [item.id, item.duration, dismiss]);
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.96, transition: { duration: 0.15 } }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      className={cn("pointer-events-auto flex w-full items-start gap-3 rounded-[16px] border border-border bg-surface p-3.5 pr-2 shadow-soft-lg")}
      role={item.kind === "error" ? "alert" : "status"}
    >
      <span className="mt-0.5">{icons[item.kind]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{item.title}</p>
        {item.body && <p className="mt-0.5 text-sm text-muted">{item.body}</p>}
      </div>
      {item.action && (
        <button
          type="button"
          className="h-9 shrink-0 rounded-[10px] px-3 text-sm font-semibold text-primary-ink hover:bg-primary-soft"
          onClick={() => {
            item.action?.run();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      {item.onUndo && (
        <button
          type="button"
          className="h-9 rounded-[10px] px-3 text-sm font-semibold text-primary-ink hover:bg-primary-soft"
          onClick={() => {
            item.onUndo?.();
            dismiss(item.id);
          }}
        >
          {t.common.undo}
        </button>
      )}
      <button type="button" aria-label={t.common.close} onClick={() => dismiss(item.id)} className="grid size-9 place-items-center rounded-[10px] text-muted hover:bg-surface-2">
        <X className="size-4" />
      </button>
    </motion.div>
  );
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] mx-auto flex w-full max-w-sm flex-col gap-2 px-4 md:bottom-6 md:right-6 md:left-auto md:mx-0" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((i) => (
          <ToastView key={i.id} item={i} />
        ))}
      </AnimatePresence>
    </div>
  );
}
