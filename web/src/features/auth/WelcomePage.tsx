import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, Backpack, GraduationCap } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Uchqun } from "@/design/Uchqun";
import { Button } from "@/design/ui/Button";
import { Page } from "@/design/motion";
import { t } from "@/i18n";
import { useUi } from "@/app/store";
import { CLOUD } from "@/data/cloud/config";
import type { Role } from "@/data/types";

const samples: { role: Role; title: string; body: string; Icon: typeof Backpack; tone: string }[] = [
  { role: "teacher", title: "Ustoz sifatida", body: "Dilnoza Karimova · 3 ta sinf", Icon: GraduationCap, tone: "bg-primary-soft text-primary-ink" },
  { role: "student", title: "Oʻquvchi sifatida", body: "Madina Yusupova · 8-B", Icon: Backpack, tone: "bg-info-soft text-info-ink" },
];

export default function WelcomePage() {
  const nav = useNavigate();
  const ui = useUi();
  // namuna akkaunt: ro'yxatdan o'tmasdan, tayyor ma'lumotlar bilan ko'rish
  const tryAs = (r: Role) => {
    ui.setRole(r);
    ui.signIn();
    nav(`/${r}`);
  };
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
        {!CLOUD && (
          <div className="mt-8 w-full max-w-sm">
            <p className="text-sm font-semibold text-muted">Roʻyxatdan oʻtmay koʻrish — namuna akkaunt</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {samples.map(({ role, title, body, Icon, tone }, i) => (
                <motion.button
                  key={role}
                  type="button"
                  onClick={() => tryAs(role)}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + i * 0.06 }}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.97 }}
                  className="card flex flex-col items-start gap-2 p-4 text-left transition-colors hover:border-primary"
                >
                  <span className={`grid size-10 place-items-center rounded-[12px] ${tone}`}><Icon className="size-5" /></span>
                  <span className="font-display text-[15px] font-semibold leading-tight">{title}</span>
                  <span className="text-xs text-muted">{body}</span>
                </motion.button>
              ))}
            </div>
          </div>
        )}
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
