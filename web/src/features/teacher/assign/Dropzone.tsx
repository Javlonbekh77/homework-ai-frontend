import { useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Camera, ImagePlus } from "lucide-react";
import { Button } from "@/design/ui/Button";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";
import { SmartCamera, requestMotion } from "@/features/camera/SmartCamera";

/** Drag-and-drop yoki kamera orqali rasm yuklash */
export function Dropzone({
  onFiles,
  title,
  body,
  compact,
  children,
}: {
  onFiles: (files: File[]) => void;
  title: ReactNode;
  body?: ReactNode;
  compact?: boolean;
  children?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [camOpen, setCamOpen] = useState(false);
  const take = (files: FileList | null) => {
    if (!files?.length) return;
    onFiles([...files].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic)$/i.test(f.name)));
  };
  return (
    <motion.div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      animate={{ scale: over ? 1.01 : 1 }}
      className={cn(
        "flex flex-col items-center justify-center rounded-[22px] border-2 border-dashed text-center transition-colors",
        compact ? "px-4 py-6" : "px-6 py-10",
        over ? "border-primary bg-primary-soft/60" : "border-border-strong bg-surface-2/50",
      )}
    >
      <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary-ink">
        <ImagePlus className="size-6" />
      </span>
      <p className="mt-3 font-display text-base font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button icon={<ImagePlus className="size-4" />} onClick={() => input.current?.click()}>
          {t.wizard.uploadCta}
        </Button>
        <Button
          variant="secondary"
          icon={<Camera className="size-4" />}
          onClick={() => {
            requestMotion();
            setCamOpen(true);
          }}
        >
          {t.wizard.camera}
        </Button>
        {children}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => {
        take(e.target.files);
        e.target.value = "";
      }} />
      <SmartCamera open={camOpen} multiple onClose={() => setCamOpen(false)} onFiles={onFiles} />
    </motion.div>
  );
}
