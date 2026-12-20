import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Uchqun, type Mood } from "./Uchqun";
import { Button } from "./ui/Button";
import { t } from "@/i18n";

export function EmptyState({
  title,
  action,
  onAction,
  mood = "happy",
  icon,
  compact,
}: {
  title: ReactNode;
  action?: string;
  onAction?: () => void;
  mood?: Mood;
  icon?: ReactNode;
  compact?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex flex-col items-center text-center ${compact ? "py-6" : "py-12"}`}
    >
      {icon ?? <Uchqun mood={mood} size={compact ? 64 : 104} />}
      <p className={`mt-4 max-w-xs font-medium ${compact ? "text-sm" : "text-base"}`}>{title}</p>
      {action && onAction && (
        <Button className="mt-5" onClick={onAction}>
          {action}
        </Button>
      )}
    </motion.div>
  );
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center" role="alert">
      <Uchqun mood="thinking" size={80} />
      <h2 className="mt-4 text-lg font-semibold">{t.common.errorTitle}</h2>
      <p className="mt-1.5 max-w-sm text-sm text-muted">{t.common.errorBody}</p>
      {onRetry && (
        <Button className="mt-5" variant="secondary" onClick={onRetry}>
          {t.common.retry}
        </Button>
      )}
    </div>
  );
}
