import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Button } from "@/design/ui/Button";
import { CountUp } from "@/design/ui/CountUp";
import { FlameIcon, Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

/** Soʻrovnoma natijasi: shaxsiy tejalgan vaqt hisobi */
export function calcSavings(hours: number) {
  const withSc = Math.max(0.5, Math.round(hours * 0.19 * 2) / 2);
  const monthly = Math.round((hours - withSc) * 4);
  return { withSc, monthly };
}

const fmt = (n: number) => n.toLocaleString("uz-UZ", { maximumFractionDigits: 1 }).replace(".", ",");

export default function TeacherResultPage() {
  const nav = useNavigate();
  const hours = Number(useUi((s) => s.teacherSurvey.hours) ?? 8);
  const { withSc, monthly } = calcSavings(hours);
  const r = t.survey.resultTeacher;
  return (
    <AuthShell>
      <Page className="pt-4 md:pt-10">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-ink">{r.eyebrow}</p>
          <div className="mx-auto mt-4 w-fit"><Uchqun mood="victory" size={110} /></div>
        </div>

        <div className="relative mt-6 overflow-hidden rounded-[28px] bg-cta p-6 text-white shadow-[0_20px_50px_-20px_rgba(226,70,42,0.7)] md:p-8">
          <div aria-hidden className="absolute -right-10 -top-10 size-48 rounded-full bg-white/10" />
          <p className="relative text-sm font-semibold text-white/85">{r.saved}</p>
          <p className="relative mt-1 font-display text-6xl font-bold leading-none md:text-7xl">
            <CountUp to={monthly} duration={1.6} /> <span className="text-2xl md:text-3xl">{r.hoursShort}</span>
          </p>
          <div className="relative mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-[16px] bg-white/15 p-3.5 backdrop-blur-sm">
              <p className="text-xs font-semibold text-white/85">{r.now}</p>
              <p className="font-display text-2xl font-bold">~<CountUp to={hours} /> {r.hoursShort}</p>
            </div>
            <div className="rounded-[16px] bg-white/25 p-3.5 backdrop-blur-sm">
              <p className="flex items-center gap-1 text-xs font-semibold text-white/90"><FlameIcon size={14} /> {r.with}</p>
              <p className="font-display text-2xl font-bold">~<CountUp to={withSc} decimals={withSc % 1 ? 1 : 0} format={(n) => fmt(Math.round(n * 2) / 2)} /> {r.hoursShort}</p>
            </div>
          </div>
        </div>

        <p className="mt-6 text-balance text-center text-[15px] font-medium">{r.sentence(hours, fmt(withSc), monthly)}</p>

        <ul className="mt-6 space-y-2.5">
          {r.bullets.map((b, i) => (
            <motion.li key={b} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.6 + i * 0.08 }} className="card flex items-center gap-3 px-4 py-3 text-sm">
              <CheckCircle2 className="size-5 shrink-0 text-success" />
              {b}
            </motion.li>
          ))}
        </ul>

        <Button variant="fire" size="lg" block className="mt-8" iconRight={<ArrowRight className="size-5" />} onClick={() => nav("/pricing?for=teacher")}>
          {r.cta}
        </Button>
      </Page>
    </AuthShell>
  );
}
