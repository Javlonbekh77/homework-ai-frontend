import { useState, type ReactNode } from "react";
import { Flame, Plus, Send, Trash2, Search, Star } from "lucide-react";
import { Page } from "@/design/motion";
import { Button } from "@/design/ui/Button";
import { Card, CardHeader } from "@/design/ui/Card";
import { Badge, Chip } from "@/design/ui/Badge";
import { ProgressBar, ProgressRing } from "@/design/ui/Progress";
import { CountUp } from "@/design/ui/CountUp";
import { Skeleton, SkeletonCard } from "@/design/ui/Skeleton";
import { Avatar } from "@/design/ui/Avatar";
import { Sparkline } from "@/design/ui/Sparkline";
import { Dialog } from "@/design/ui/Dialog";
import { Input, Switch, Textarea } from "@/design/ui/Field";
import { Segmented, Tabs } from "@/design/ui/Tabs";
import { toast } from "@/design/ui/Toast";
import { EmptyState } from "@/design/EmptyState";
import { FlameIcon, Uchqun } from "@/design/Uchqun";
import { BadgeArt, BADGE_IDS } from "@/design/BadgeArt";
import { NotebookSvg } from "@/design/Notebook";
import { ThemeToggle } from "@/app/ThemeToggle";
import { DemoSwitch } from "@/app/DemoSwitch";
import { t } from "@/i18n";

const swatches = [
  "bg", "surface", "surface-2", "border", "text", "text-muted", "primary", "primary-fill", "primary-soft", "ember", "gold", "success", "info",
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Showcase() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("a");
  const [seg, setSeg] = useState<"m" | "y">("m");
  const [sw, setSw] = useState(true);
  const [chip, setChip] = useState("Matematika");
  return (
    <div className="space-y-10">
      <Section title={t.design.colors}>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
          {swatches.map((s) => (
            <div key={s} className="overflow-hidden rounded-[14px] border border-border">
              <div className="h-14" style={{ background: `var(--${s})` }} />
              <div className="bg-surface px-2 py-1.5 font-mono text-[11px] text-muted">--{s}</div>
            </div>
          ))}
          <div className="overflow-hidden rounded-[14px] border border-border">
            <div className="h-14 bg-fire" />
            <div className="bg-surface px-2 py-1.5 font-mono text-[11px] text-muted">fire</div>
          </div>
        </div>
      </Section>

      <Section title={t.design.type}>
        <Card className="space-y-2 p-6">
          <p className="font-display text-4xl font-bold tnum">
            <CountUp to={26} /> soat
          </p>
          <h3 className="font-display text-xl font-semibold">{t.design.sampleHeading}</h3>
          <p className="max-w-prose text-[15px] text-muted">{t.design.sampleBody}</p>
          <p className="text-sm">Oʻzbekcha harflar: oʻ, gʻ, Oʻ, Gʻ · taʼlim · 0123456789</p>
        </Card>
      </Section>

      <Section title={t.design.buttons}>
        <div className="flex flex-wrap gap-3">
          <Button variant="fire" icon={<Flame className="size-5" />}>{t.ui.fire}</Button>
          <Button icon={<Plus className="size-5" />}>{t.ui.primary}</Button>
          <Button variant="secondary">{t.ui.secondary}</Button>
          <Button variant="soft" icon={<Send className="size-4" />}>{t.common.send}</Button>
          <Button variant="ghost">{t.ui.ghost}</Button>
          <Button variant="danger" icon={<Trash2 className="size-4" />}>{t.ui.danger}</Button>
          <Button loading>{t.ui.loading}</Button>
          <Button disabled>{t.ui.disabled}</Button>
          <Button size="icon" variant="secondary" aria-label={t.common.search}><Search className="size-5" /></Button>
        </div>
      </Section>

      <Section title={t.design.badges}>
        <div className="flex flex-wrap gap-2">
          <Badge tone="primary">{t.ui.new}</Badge>
          <Badge tone="gold">{t.ui.checking}</Badge>
          <Badge tone="success">{t.ui.graded}</Badge>
          <Badge tone="ember">{t.ui.overdue}</Badge>
          <Badge tone="info">{t.ui.draft}</Badge>
          <Badge tone="violet" icon={<Star className="size-3" />}>Pro</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {["Matematika", "Fizika", "Ona tili"].map((c, i) => (
            <Chip key={c} active={chip === c} onClick={() => setChip(c)} color={["var(--primary)", "var(--info)", "var(--violet)"][i]}>
              {c}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Tabs value={tab} onValueChange={setTab} items={[{ value: "a", label: "Joriy", count: 3 }, { value: "b", label: "Topshirilgan" }, { value: "c", label: "Muddati oʻtgan" }]} />
          <Segmented label="Davr" value={seg} onChange={setSeg} options={[{ value: "m", label: "Oylik" }, { value: "y", label: <>Yillik <Badge tone="success" size="sm">2 oy tekin</Badge></> }]} />
        </div>
      </Section>

      <Section title={t.design.cards}>
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <CardHeader title="Tekshirilgan ishlar" subtitle="Bu hafta" icon={<Flame className="size-5" />} />
            <div className="mt-4 flex items-end justify-between">
              <p className="font-display text-3xl font-bold tnum"><CountUp to={142} /></p>
              <Sparkline data={[3, 5, 4, 7, 6, 9, 11]} />
            </div>
          </Card>
          <Card className="flex items-center gap-4 p-5">
            <ProgressRing value={187 / 300} tone="fire" label="Tarif sarfi">
              <span className="font-display text-sm font-bold tnum">187</span>
            </ProgressRing>
            <div className="flex-1 space-y-3">
              <ProgressBar value={0.62} label="62%" />
              <ProgressBar value={0.85} tone="success" label="85%" />
              <ProgressBar value={0.3} tone="ember" label="30%" />
            </div>
          </Card>
          <Card className="flex items-center gap-3 p-5">
            <Avatar name="Madina Yusupova" size={48} />
            <div className="flex-1">
              <p className="font-semibold">Madina Yusupova</p>
              <p className="flex items-center gap-1 text-sm text-muted"><FlameIcon size={16} /> 12 kun</p>
            </div>
            <Badge tone="success">4,8</Badge>
          </Card>
        </div>
      </Section>

      <Section title={t.design.mascot}>
        <Card className="flex flex-wrap items-end justify-around gap-6 p-6">
          {(["happy", "thinking", "victory", "sleepy"] as const).map((m) => (
            <div key={m} className="text-center">
              <Uchqun mood={m} size={96} />
              <p className="mt-2 text-xs text-muted">{t.mascot[m]}</p>
            </div>
          ))}
        </Card>
      </Section>

      <Section title={t.design.badgesSet}>
        <Card className="grid grid-cols-4 gap-4 p-6 sm:grid-cols-7">
          {BADGE_IDS.map((id, i) => (
            <div key={id} className="grid place-items-center"><BadgeArt id={id} earned={i % 4 !== 3} size={64} /></div>
          ))}
        </Card>
      </Section>

      <Section title={t.design.inputs}>
        <Card className="grid gap-4 p-6 md:grid-cols-2">
          <Input label="Vazifa nomi" placeholder={t.design.placeholder} />
          <Input label={t.common.search} icon={<Search className="size-4" />} placeholder="Oʻquvchi, sinf…" />
          <Textarea label="Izoh" placeholder="Oʻquvchilarga qisqa izoh" />
          <div>
            <Switch checked={sw} onChange={setSw} label="Ovoz effektlari" description="Mashqda toʻgʻri javobda yoqimli ovoz" />
          </div>
        </Card>
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title={t.design.skeleton}>
          <div className="space-y-3">
            <Skeleton className="h-6 w-1/2" />
            <SkeletonCard />
          </div>
        </Section>
        <Section title={t.design.empty}>
          <Card>
            <EmptyState compact title={t.design.emptyTitle} action={t.design.emptyCta} onAction={() => toast.demo()} />
          </Card>
        </Section>
      </div>

      <Section title={`${t.design.toast} · ${t.design.dialog}`}>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => toast.success(t.design.toastDemo, { onUndo: () => toast.info(t.common.undo) })}>{t.design.showToast}</Button>
          <Button variant="secondary" onClick={() => toast.error(t.common.errorTitle, { body: t.common.errorBody })}>Xato</Button>
          <Button variant="secondary" onClick={() => setOpen(true)}>{t.design.openDialog}</Button>
        </div>
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={t.design.dialogTitle}
          description={t.design.dialogBody}
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
              <Button variant="danger" onClick={() => { setOpen(false); toast.success(t.common.deleted, { onUndo: () => undefined }); }}>{t.common.delete}</Button>
            </>
          }
        />
      </Section>

      <Section title="Daftar (SVG)">
        <Card className="max-w-md overflow-hidden p-0">
          <NotebookSvg
            seed={4}
            firstErrorIndex={2}
            lines={[
              { label: "1.", work: "3/4 + 1/8 = 7/8", mark: "correct" },
              { label: "2.", work: "25% · 80 = 20", mark: "correct" },
              { label: "3.", work: "2/3 + 1/5 = 3/8", mark: "incorrect" },
              { label: "4.", work: "x + 7 = 12, x = 5", mark: "uncertain" },
            ]}
          />
        </Card>
      </Section>
    </div>
  );
}

export default function DesignPage() {
  return (
    <Page className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t.design.title}</h1>
          <p className="text-muted">{t.design.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <DemoSwitch />
          <ThemeToggle />
        </div>
      </header>
      <Showcase />
      <h2 className="mb-4 mt-12 font-display text-lg font-semibold">{t.theme.dark}</h2>
      <div className="dark rounded-[28px] bg-bg p-4 text-text md:p-8">
        <Showcase />
      </div>
    </Page>
  );
}
