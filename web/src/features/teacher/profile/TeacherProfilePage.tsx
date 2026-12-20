import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CreditCard, HelpCircle, LogOut, Moon, Monitor, Sun } from "lucide-react";
import { api } from "@/data/api";
import { useMe } from "@/data/hooks";
import { useUi, type ThemeMode } from "@/app/store";
import { Card } from "@/design/ui/Card";
import { Avatar } from "@/design/ui/Avatar";
import { Button } from "@/design/ui/Button";
import { Badge } from "@/design/ui/Badge";
import { Dialog } from "@/design/ui/Dialog";
import { Input, Select, Switch } from "@/design/ui/Field";
import { ProgressRing } from "@/design/ui/Progress";
import { Segmented } from "@/design/ui/Tabs";
import { Skeleton, SkeletonPage } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { PricingContent } from "@/features/billing/PricingPage";
import { money, teacherPlans } from "@/features/billing/plans";
import { usePushPrompt } from "@/features/notifications/PushPrompt";
import { SectionTitle, shortDate } from "../shared/bits";
import { t } from "@/i18n";

const p = t.tprofile;

export default function TeacherProfilePage() {
  const nav = useNavigate();
  const loc = useLocation();
  const { data: me, isLoading, isError, refetch } = useMe();
  const { data: payments } = useQuery({ queryKey: ["payments"], queryFn: api.getPayments });
  const ui = useUi();
  const [planOpen, setPlanOpen] = useState(false);
  const [logout, setLogout] = useState(false);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState("");
  const push = usePushPrompt();

  useEffect(() => {
    if (loc.hash === "#plan" && me) document.getElementById("plan")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loc.hash, me]);

  if (isLoading) return <SkeletonPage />;
  if (isError || !me) return <ErrorState onRetry={() => void refetch()} />;

  const plan = teacherPlans.find((x) => x.id === ui.teacherPlan) ?? teacherPlans[1];
  const limit = ui.teacherPlan === "pro" ? 1000 : ui.teacherPlan === "standard" ? 300 : 0;

  return (
    <Page className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-2xl font-bold md:text-3xl">{p.title}</h1>

      <Card className="flex flex-wrap items-center gap-5 p-5">
        <Avatar name={me.full_name} color={me.avatar_color} size={72} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl font-bold">{me.full_name}</p>
          <p className="text-muted">{me.school} · {me.subjects.join(", ")}</p>
        </div>
        <Button variant="secondary" onClick={() => { setName(me.full_name); setEdit(true); }}>{p.edit}</Button>
      </Card>

      <Card id="plan" className="scroll-mt-24 p-5">
        <SectionTitle title={p.plan} action={<Button size="sm" onClick={() => setPlanOpen(true)}>{p.changePlan}</Button>} />
        <div className="flex flex-wrap items-center gap-5">
          {limit > 0 ? (
            <ProgressRing value={me.checks_used / limit} size={96} stroke={10} tone="fire">
              <span className="font-display text-lg font-bold tnum">{me.checks_used}</span>
            </ProgressRing>
          ) : null}
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <p className="font-display text-xl font-bold">{plan.name}</p>
              <Badge tone="primary">{money(plan.monthly)} soʻm/oy</Badge>
            </div>
            {limit > 0 && <p className="mt-1 text-muted">{p.usage}: <b className="text-text tnum">{me.checks_used} / {limit}</b></p>}
            <p className="mt-1 text-sm text-muted">{p.renews}: 15-yanvar</p>
          </div>
        </div>
        <div className="mt-5">
          <p className="mb-2 text-sm font-semibold">{p.history}</p>
          {!payments ? (
            <Skeleton className="h-24" />
          ) : (
            <ul className="divide-y divide-border rounded-[16px] border border-border">
              {payments.map((pay) => (
                <li key={pay.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <CreditCard className="size-4 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{pay.plan}</span>
                    <span className="block text-xs text-muted">{shortDate(pay.date)} · {pay.method}</span>
                  </span>
                  <b className="whitespace-nowrap tnum">{money(pay.amount)} soʻm</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <SectionTitle title={p.settings} />
        <Segmented<ThemeMode>
          label={t.theme.label}
          value={ui.theme}
          onChange={ui.setTheme}
          options={[
            { value: "light", label: <span className="flex items-center gap-1.5"><Sun className="hidden size-4 sm:block" />{t.theme.light}</span> },
            { value: "dark", label: <span className="flex items-center gap-1.5"><Moon className="hidden size-4 sm:block" />{t.theme.dark}</span> },
            { value: "system", label: <span className="flex items-center gap-1.5"><Monitor className="hidden size-4 sm:block" />{t.theme.system}</span> },
          ]}
        />
        <Select
          label={p.language}
          value="uz"
          onChange={() => toast.demo(p.langRu)}
          options={[
            { value: "uz", label: p.langUz },
            { value: "ru", label: p.langRu },
          ]}
        />
      </Card>

      <Card className="p-5">
        <SectionTitle title={p.notifSettings} />
        <Switch checked={!!ui.pushPrefs.enabled} onChange={(v) => (v ? push.ask() : ui.setPushPref("enabled", false))} label={p.push} description={p.pushAsk} />
        <div className="mt-2 divide-y divide-border">
          {(Object.keys(p.pushTypes) as (keyof typeof p.pushTypes)[]).map((k) => (
            <Switch key={k} checked={ui.pushPrefs[k] ?? true} onChange={(v) => ui.setPushPref(k, v)} label={p.pushTypes[k]} />
          ))}
        </div>
      </Card>

      <Card className="p-2">
        <p className="px-3 pt-3 font-display font-semibold">{p.help}</p>
        {p.helpItems.map((h) => (
          <button key={h} type="button" onClick={() => toast.demo(h)} className="flex min-h-12 w-full items-center gap-3 rounded-[12px] px-3 text-left hover:bg-surface-2">
            <HelpCircle className="size-5 text-muted" />
            <span className="flex-1">{h}</span>
            <ChevronRight className="size-4 text-muted" />
          </button>
        ))}
      </Card>

      <Button variant="danger" block icon={<LogOut className="size-4" />} onClick={() => setLogout(true)}>{p.logout}</Button>

      <Dialog open={planOpen} onOpenChange={setPlanOpen} size="xl" title={p.changePlan}>
        <div className="pb-4"><PricingContent who="teacher" embedded onDone={() => setPlanOpen(false)} /></div>
      </Dialog>

      <Dialog
        open={edit}
        onOpenChange={setEdit}
        size="sm"
        title={p.edit}
        footer={<Button onClick={() => { setEdit(false); toast.success(t.common.saved); }}>{t.common.save}</Button>}
      >
        <div className="space-y-4 pb-4">
          <Input label={p.name} value={name} onChange={(e) => setName(e.target.value)} />
          <Input label={p.school} defaultValue={me.school} />
        </div>
      </Dialog>

      <Dialog
        open={logout}
        onOpenChange={setLogout}
        size="sm"
        title={p.logoutConfirm}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogout(false)}>{t.common.cancel}</Button>
            <Button variant="danger" onClick={() => { ui.signOut(); nav("/welcome"); }}>{p.logout}</Button>
          </>
        }
      />
      {push.node}
    </Page>
  );
}
