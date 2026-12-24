import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Dialog } from "@/design/ui/Dialog";
import { Button } from "@/design/ui/Button";
import { Uchqun } from "@/design/Uchqun";
import { celebrate } from "@/design/confetti";
import { cn } from "@/design/ui/cn";
import { api } from "@/data/api";
import { toast } from "@/design/ui/Toast";
import { money } from "./plans";
import { t } from "@/i18n";

type Method = "Click" | "Payme";

/** Mock toʻlov oynasi: 1,5 soniyadan keyin “Toʻlov muvaffaqiyatli” */
export function PaymentDialog({
  open,
  onOpenChange,
  planName,
  amount,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  planName: string;
  amount: number;
  onSuccess: () => void;
}) {
  const [method, setMethod] = useState<Method>("Click");
  const [stage, setStage] = useState<"choose" | "processing" | "done">("choose");

  useEffect(() => {
    if (open) setStage("choose");
  }, [open]);

  const pay = async () => {
    setStage("processing");
    try {
      await api.pay(planName, method);
      setStage("done");
      celebrate();
    } catch (e) {
      setStage("choose");
      toast.info((e as Error).message);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => stage !== "processing" && onOpenChange(v)}
      title={stage === "done" ? t.payment.success : t.payment.title(planName)}
      description={stage === "choose" ? t.payment.choose : undefined}
      size="sm"
      footer={
        stage === "choose" ? (
          <Button block size="lg" onClick={pay}>
            {t.payment.pay} · {money(amount)} soʻm
          </Button>
        ) : stage === "done" ? (
          <Button
            block
            size="lg"
            onClick={() => {
              onOpenChange(false);
              onSuccess();
            }}
          >
            {t.payment.goOn}
          </Button>
        ) : undefined
      }
    >
      {stage === "choose" && (
        <div className="space-y-4 pb-2">
          <div role="radiogroup" aria-label={t.payment.choose} className="grid grid-cols-2 gap-3">
            {(["Click", "Payme"] as Method[]).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === m}
                onClick={() => setMethod(m)}
                className={cn(
                  "flex h-20 flex-col items-center justify-center rounded-[16px] border-2 font-display text-lg font-bold transition-colors",
                  method === m ? "border-primary bg-primary-soft" : "border-border hover:bg-surface-2",
                )}
              >
                <span className={m === "Click" ? "text-[#1F7AE0] dark:text-[#6FB0FF]" : "text-[#0F9D9A] dark:text-[#4CC9C5]"}>{m}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between rounded-[14px] bg-surface-2 px-4 py-3">
            <span className="text-muted">{t.payment.total}</span>
            <span className="font-display text-lg font-bold tnum">{money(amount)} soʻm</span>
          </div>
          <p className="text-center text-xs text-muted">{t.payment.demoNote}</p>
        </div>
      )}
      {stage === "processing" && (
        <div className="flex flex-col items-center py-10" role="status">
          <Loader2 className="size-10 animate-spin text-primary" />
          <p className="mt-4 font-medium">{t.payment.processing}</p>
        </div>
      )}
      {stage === "done" && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex flex-col items-center py-6 text-center">
          <Uchqun mood="victory" size={110} />
          <p className="mt-3 flex items-center gap-2 font-semibold text-success-ink">
            <CheckCircle2 className="size-5" /> {t.payment.successBody(planName)}
          </p>
        </motion.div>
      )}
    </Dialog>
  );
}
