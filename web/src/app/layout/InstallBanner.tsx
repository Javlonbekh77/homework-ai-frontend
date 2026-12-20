import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/design/ui/Button";
import { Uchqun } from "@/design/Uchqun";
import { toast } from "@/design/ui/Toast";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    toast.success(t.install.installed);
    listeners.forEach((l) => l());
  });
}

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
}

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return {
    canPrompt: !!deferred,
    ios: isIos() && !isStandalone(),
    installed: isStandalone(),
    prompt: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      force((x) => x + 1);
    },
  };
}

/** Android va desktopʼda “Ilovani oʻrnatish”, iPhoneʼda qisqa koʻrsatma */
export function InstallBanner() {
  const dismissed = useUi((s) => s.installDismissed);
  const dismiss = useUi((s) => s.dismissInstall);
  const { canPrompt, ios, prompt } = useInstall();
  const show = !dismissed && (canPrompt || ios);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="region"
          aria-label={t.install.title}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md md:bottom-6 md:left-auto md:right-6 md:mx-0"
        >
          {/* Suzuvchi karta: kontentni surmaydi (CLS yoʻq) */}
          <div className="card flex items-start gap-3 p-4 shadow-soft-lg">
            <Uchqun size={44} animate={false} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{ios ? t.install.iosTitle : t.install.title}</p>
              {ios ? (
                <ol className="mt-1.5 space-y-1 text-sm text-muted">
                  {t.install.iosSteps.map((s, i) => (
                    <li key={s} className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-ink">{i + 1}</span>
                      {s}
                      {i === 0 && <Share className="size-4 text-info" aria-hidden />}
                    </li>
                  ))}
                </ol>
              ) : (
                <>
                  <p className="mt-0.5 text-sm text-muted">{t.install.body}</p>
                  <Button size="sm" className="mt-3" icon={<Download className="size-4" />} onClick={prompt}>
                    {t.install.cta}
                  </Button>
                </>
              )}
            </div>
            <button type="button" onClick={dismiss} aria-label={t.install.dismiss} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-muted hover:bg-surface-2">
              <X className="size-5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
