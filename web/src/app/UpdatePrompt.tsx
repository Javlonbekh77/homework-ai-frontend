import { AnimatePresence, motion } from "motion/react";
import { RefreshCw, X } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Button } from "@/design/ui/Button";
import { t } from "@/i18n";

/** Service worker yangi versiyani topganda yangilash taklifi */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // har soatda yangilanishni tekshiramiz
      if (reg) window.setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
  });
  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          role="status"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          className="fixed inset-x-3 bottom-24 z-[80] mx-auto flex max-w-md items-center gap-3 rounded-[18px] border border-border bg-surface p-3 shadow-soft-lg md:bottom-6"
        >
          <RefreshCw className="ml-1 size-5 text-primary" />
          <p className="flex-1 text-sm font-semibold">{t.install.update}</p>
          <Button size="sm" onClick={() => void updateServiceWorker(true)}>{t.install.reload}</Button>
          <Button size="icon" variant="ghost" aria-label={t.install.dismiss} onClick={() => setNeedRefresh(false)}><X className="size-4" /></Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
