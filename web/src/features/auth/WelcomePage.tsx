import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Uchqun } from "@/design/Uchqun";
import { Button } from "@/design/ui/Button";
import { Page } from "@/design/motion";
import { t } from "@/i18n";

export default function WelcomePage() {
  const nav = useNavigate();
  return (
    <AuthShell>
      <Page className="flex min-h-[calc(100dvh-120px)] flex-col items-center justify-center text-center">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 16 }}>
          <Uchqun mood="happy" size={168} />
        </motion.div>
        <h1 className="mt-6 text-balance font-display text-[28px] font-bold leading-tight md:text-4xl">{t.auth.welcomeTitle}</h1>
        <p className="mt-3 max-w-md text-balance text-[15px] text-muted md:text-base">{t.auth.welcomeBody}</p>
        <div className="mt-8 flex w-full max-w-sm flex-col gap-3">
          <Button variant="fire" size="lg" block iconRight={<ArrowRight className="size-5" />} onClick={() => nav("/login")}>
            {t.auth.start}
          </Button>
          <Button variant="ghost" block onClick={() => nav("/login")}>
            {t.auth.haveAccount}
          </Button>
        </div>
        <dl className="mt-10 grid w-full max-w-md grid-cols-3 gap-3">
          {t.auth.stats.map((s, i) => (
            <motion.div key={s.label} className="card px-2 py-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.06 }}>
              <dt className="sr-only">{s.label}</dt>
              <dd className="font-display text-lg font-bold text-primary-ink">{s.value}</dd>
              <dd className="text-xs text-muted">{s.label}</dd>
            </motion.div>
          ))}
        </dl>
      </Page>
    </AuthShell>
  );
}
