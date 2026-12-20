import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { Check, Minus, Send, Sparkles, ChevronDown } from "lucide-react";
import { AuthShell } from "@/features/auth/AuthShell";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Segmented } from "@/design/ui/Tabs";
import { Dialog } from "@/design/ui/Dialog";
import { toast } from "@/design/ui/Toast";
import { Page } from "@/design/motion";
import { Uchqun } from "@/design/Uchqun";
import { celebrate } from "@/design/confetti";
import { cn } from "@/design/ui/cn";
import { useUi } from "@/app/store";
import { PaymentDialog } from "./PaymentDialog";
import { money, studentMatrix, studentPlans, teacherMatrix, teacherPlans, yearlyPerMonth, type Cell, type PlanDef } from "./plans";
import { t } from "@/i18n";

const p = t.pricing;

function CellView({ v }: { v: Cell }) {
  if (v === true) return <Check className="mx-auto size-5 text-success" aria-label={t.common.yes} />;
  if (v === false) return <Minus className="mx-auto size-5 text-muted/60" aria-label={t.common.no} />;
  return <span className="text-sm font-medium">{v}</span>;
}

export function PricingContent({ who, embedded, onDone }: { who: "teacher" | "student"; embedded?: boolean; onDone: () => void }) {
  const [period, setPeriod] = useState<"m" | "y">("m");
  const [paying, setPaying] = useState<PlanDef<string> | null>(null);
  const [trial, setTrial] = useState(false);
  const ui = useUi();
  const plans: PlanDef<string>[] = who === "teacher" ? teacherPlans : studentPlans;
  const matrix = who === "teacher" ? teacherMatrix : studentMatrix;
  const rows = who === "teacher" ? p.teacherRows : p.studentRows;
  const current = who === "teacher" ? ui.teacherPlan : ui.studentPlan;

  const price = (pl: PlanDef<string>) => (period === "m" ? pl.monthly : yearlyPerMonth(pl.monthly));
  const choose = (pl: PlanDef<string>) => {
    if (pl.monthly === 0) {
      if (who === "teacher") ui.setTeacherPlan("free");
      else ui.setStudentPlan("free");
      onDone();
      return;
    }
    if (who === "teacher" && pl.id === "standard") {
      ui.setTeacherPlan("standard");
      setTrial(true);
      celebrate();
      return;
    }
    setPaying(pl);
  };

  return (
    <>
      <div className="text-center">
        <h1 className={cn("font-display font-bold", embedded ? "text-xl" : "text-2xl md:text-3xl")}>{p.title}</h1>
        <p className="mt-2 text-muted">{who === "teacher" ? p.subtitleTeacher : p.subtitleStudent}</p>
        <Segmented
          className="mt-6"
          label={p.monthly}
          value={period}
          onChange={setPeriod}
          options={[
            { value: "m", label: p.monthly },
            { value: "y", label: <>{p.yearly} <Badge tone="success" size="sm">{p.twoFree}</Badge></> },
          ]}
        />
      </div>

      <div className={cn("mx-auto mt-8 grid items-stretch gap-4", plans.length === 3 ? "max-w-5xl md:grid-cols-3" : "max-w-3xl md:grid-cols-2")}>
        {plans.map((pl, i) => (
          <motion.article
            key={pl.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06, type: "spring", stiffness: 300, damping: 28 }}
            className={cn(
              "relative flex flex-col rounded-[24px] p-6",
              pl.highlight ? "bg-surface shadow-soft-lg ring-2 ring-primary md:-my-3 md:py-9" : "card",
            )}
            aria-label={pl.name}
          >
            {pl.highlight && (
              <span className="absolute -top-3.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-fire px-3.5 py-1.5 text-xs font-bold text-white shadow-soft">
                <Sparkles className="size-3.5" /> {p.recommended}
              </span>
            )}
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">{pl.name}</h2>
              {current === pl.id && <Badge tone="primary">{p.current}</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted">{pl.blurb}</p>
            <div className="mt-5 flex items-baseline gap-1.5">
              {pl.monthly === 0 ? (
                <>
                  <span className="font-display text-3xl font-bold tnum">0</span>
                  <span className="text-sm text-muted">{p.perMonth}</span>
                </>
              ) : (
                <>
                  <motion.span key={period} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="font-display text-3xl font-bold tnum">
                    {money(price(pl))}
                  </motion.span>
                  <span className="text-sm text-muted">{p.perMonth}</span>
                </>
              )}
            </div>
            <p className="mt-1 h-5 text-xs text-muted">{period === "y" && pl.monthly > 0 ? p.billedYearly(money(pl.monthly * 10)) : ""}</p>
            <ul className="mt-5 flex-1 space-y-2.5">
              {pl.features.map((f) => (
                <li key={f} className="flex gap-2.5 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                  {f}
                </li>
              ))}
            </ul>
            {who === "teacher" && pl.id !== "free" && <p className="mt-4 text-xs text-muted">{p.checkNote}</p>}
            <div className="mt-5 space-y-2">
              <Button block size="lg" variant={pl.highlight ? "fire" : pl.monthly === 0 ? "secondary" : "primary"} onClick={() => choose(pl)}>
                {who === "teacher" && pl.id === "standard" ? p.trial : pl.monthly === 0 ? p.startFree : p.choose}
              </Button>
              {who === "student" && pl.id === "plus" && (
                <Button
                  block
                  variant="soft"
                  icon={<Send className="size-4" />}
                  onClick={() => toast.success(p.sentToParent, { body: p.sentToParentBody })}
                >
                  {p.sendToParent}
                </Button>
              )}
            </div>
          </motion.article>
        ))}
      </div>

      <section className="mx-auto mt-14 max-w-5xl" aria-labelledby="cmp">
        <h2 id="cmp" className="mb-4 font-display text-lg font-semibold">{p.compare}</h2>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-border">
                <th className="p-4 text-sm font-semibold text-muted" scope="col" />
                {plans.map((pl) => (
                  <th key={pl.id} scope="col" className={cn("p-4 text-center font-display text-sm font-semibold", pl.highlight && "text-primary-ink")}>
                    {pl.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={r} className="border-b border-border last:border-0">
                  <th scope="row" className="p-4 text-sm font-medium">{r}</th>
                  {matrix[ri].map((c, ci) => (
                    <td key={ci} className={cn("p-4 text-center", plans[ci].highlight && "bg-primary-soft/40")}>
                      <CellView v={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mx-auto mt-12 max-w-3xl" aria-labelledby="faq">
        <h2 id="faq" className="mb-4 font-display text-lg font-semibold">{p.faqTitle}</h2>
        <div className="space-y-2">
          {p.faq.map((f) => (
            <details key={f.q} className="card group px-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold">
                {f.q}
                <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-4 text-[15px] text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {!embedded && (
        <div className="mt-10 text-center">
          <Button variant="ghost" onClick={onDone}>{p.skip}</Button>
        </div>
      )}

      <PaymentDialog
        open={!!paying}
        onOpenChange={(v) => !v && setPaying(null)}
        planName={paying?.name ?? ""}
        amount={paying ? (period === "m" ? paying.monthly : paying.monthly * 10) : 0}
        onSuccess={() => {
          if (paying) {
            if (who === "teacher") ui.setTeacherPlan(paying.id as "pro");
            else ui.setStudentPlan("plus");
          }
          onDone();
        }}
      />
      <Dialog
        open={trial}
        onOpenChange={setTrial}
        size="sm"
        title={t.payment.trialStarted}
        footer={<Button block size="lg" onClick={() => { setTrial(false); onDone(); }}>{t.payment.goOn}</Button>}
      >
        <div className="flex flex-col items-center py-4 text-center">
          <Uchqun mood="victory" size={100} />
          <p className="mt-3 text-muted">{t.payment.trialBody}</p>
        </div>
      </Dialog>
    </>
  );
}

export default function PricingPage() {
  const [sp] = useSearchParams();
  const who = sp.get("for") === "student" ? "student" : "teacher";
  const nav = useNavigate();
  const next = sp.get("next");
  return (
    <AuthShell wide>
      <Page className="pt-4 md:pt-8">
        <PricingContent who={who} onDone={() => nav(next ?? (who === "teacher" ? "/onboarding/class" : "/onboarding/join"))} />
      </Page>
    </AuthShell>
  );
}
