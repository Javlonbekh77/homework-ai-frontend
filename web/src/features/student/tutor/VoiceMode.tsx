import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import { Button } from "@/design/ui/Button";
import { t } from "@/i18n";

/** Ovozli rejim (mock): toʻlqin animatsiyasi va subtitrlar */
export function VoiceMode({ onClose }: { onClose: () => void }) {
  const [line, setLine] = useState(0);
  const [muted, setMuted] = useState(false);
  const lines = t.tutor.voiceLines;

  useEffect(() => {
    const id = window.setInterval(() => setLine((l) => (l + 1) % lines.length), 3200);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [lines.length, onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t.tutor.voice}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-between bg-[radial-gradient(circle_at_50%_35%,var(--primary-soft),var(--bg)_70%)] px-6 py-12"
    >
      <p className="font-display text-lg font-semibold text-muted">{t.tutor.voiceTitle}</p>
      <div className="relative grid place-items-center">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute size-48 rounded-full border-2 border-primary/30"
            animate={muted ? { scale: 1, opacity: 0.2 } : { scale: [1, 1.7], opacity: [0.5, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: "easeOut" }}
          />
        ))}
        <motion.div animate={muted ? {} : { scale: [1, 1.05, 1] }} transition={{ duration: 1.2, repeat: Infinity }}>
          <Uchqun mood="happy" size={180} />
        </motion.div>
      </div>
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <div className="flex h-12 items-end gap-1" aria-hidden>
          {Array.from({ length: 24 }).map((_, i) => (
            <motion.span
              key={i}
              className="w-1.5 rounded-full bg-primary"
              animate={muted ? { height: 4 } : { height: [6, 12 + ((i * 37) % 34), 6] }}
              transition={{ duration: 0.6 + (i % 5) * 0.12, repeat: Infinity, ease: "easeInOut" }}
            />
          ))}
        </div>
        <div className="min-h-16 text-center" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.p key={line} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="text-xl font-medium">
              {lines[line]}
            </motion.p>
          </AnimatePresence>
        </div>
        <div className="flex gap-4">
          <Button size="lg" variant="secondary" icon={muted ? <MicOff className="size-5" /> : <Mic className="size-5" />} onClick={() => setMuted(!muted)} aria-pressed={muted}>
            {muted ? t.tutor.unmute : t.tutor.mute}
          </Button>
          <Button size="lg" variant="danger" icon={<PhoneOff className="size-5" />} onClick={onClose}>{t.tutor.endVoice}</Button>
        </div>
      </div>
    </motion.div>
  );
}
