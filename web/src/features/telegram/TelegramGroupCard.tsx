import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Link2Off, RefreshCcw, Send, Users } from "lucide-react";
import { omrReport, ReportError, type TgGroup } from "@/data/api/omrReport";
import { Button } from "@/design/ui/Button";
import { Switch } from "@/design/ui/Field";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { useClassGroups } from "./classGroups";

function errText(e: unknown) {
  if (e instanceof ReportError) return e.status === 0 ? "Server bilan aloqa yoʻq (internet yoki «SmartCheck AI» ilovasi)" : e.message;
  return "Xato yuz berdi";
}

/** Sinfni Telegram guruhiga ulash: bot guruhga qo'shiladi, keyin ro'yxatdan tanlanadi */
export function TelegramGroupCard({ classId, className }: { classId: string; className: string }) {
  const link = useClassGroups((s) => s.links[classId]);
  const { link: save, unlink, setAuto } = useClassGroups.getState();
  const { data: st, isLoading, refetch, isFetching } = useQuery({ queryKey: ["botStatus"], queryFn: omrReport.status, retry: false, staleTime: 60_000 });
  const [groups, setGroups] = useState<TgGroup[] | null>(null);
  const [busy, setBusy] = useState(false);
  const bot = st?.bot;

  const find = async () => {
    setBusy(true);
    try {
      setGroups(await omrReport.groups());
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <p className="py-6 text-center text-sm text-muted">Bot tekshirilmoqda…</p>;
  if (!st?.configured || !bot)
    return (
      <div className="space-y-3 rounded-[16px] bg-gold-soft/60 p-4 text-sm">
        <p className="font-semibold text-gold-ink">{st?.error ?? "Telegram bot hali ulanmagan"}</p>
        <p className="text-muted">Serverda bot tokeni (OMR_BOT_TOKEN) boʻlishi kerak. Ulangach, shu yerda guruhni tanlaysiz.</p>
        <Button size="sm" variant="ghost" icon={<RefreshCcw className="size-4" />} loading={isFetching} onClick={() => void refetch()}>Qayta tekshirish</Button>
      </div>
    );

  if (link)
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-[16px] bg-success-soft/50 p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#2AABEE] text-white"><Send className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{link.group.title}</p>
            <p className="text-sm text-muted">{className} shu guruhga ulangan · @{bot}</p>
          </div>
          <Check className="size-5 text-success" />
        </div>
        <Switch label="Har tekshiruvdan keyin xulosani avtomatik yuborish" checked={link.auto} onChange={(v) => setAuto(classId, v)} />
        <Button variant="ghost" icon={<Link2Off className="size-4" />} onClick={() => { unlink(classId); setGroups(null); }}>Guruhdan uzish</Button>
      </div>
    );

  return (
    <div className="space-y-4">
      <ol className="space-y-2 text-sm">
        {[
          <>Telegramda <b>{className}</b> guruhini (masalan, ota-onalar guruhi) oching</>,
          <>
            <a className="font-semibold text-primary-ink underline" href={`https://t.me/${bot}?startgroup=smartcheck`} target="_blank" rel="noreferrer">@{bot}</a> ni guruhga qoʻshing
          </>,
          <>Guruhda istalgan xabar yozing, soʻng «Guruhlarni topish»ni bosing</>,
        ].map((x, i) => (
          <li key={i} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-ink">{i + 1}</span>
            <span className="pt-0.5">{x}</span>
          </li>
        ))}
      </ol>
      <Button block variant="secondary" icon={<Users className="size-4" />} loading={busy} onClick={() => void find()}>Guruhlarni topish</Button>
      {groups && (
        groups.length === 0 ? (
          <p className="rounded-[14px] bg-surface-2 p-3 text-sm text-muted">Guruh topilmadi. Bot guruhga qoʻshilganini va guruhda xabar yozilganini tekshiring.</p>
        ) : (
          <ul className="space-y-2">
            {groups.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => { save(classId, g); toast.success("Guruh ulandi", { body: `${className} → ${g.title}` }); }}
                  className={cn("flex min-h-12 w-full items-center gap-3 rounded-[12px] border border-border px-3 text-left transition-colors hover:border-primary hover:bg-primary-soft/40")}
                >
                  <Send className="size-4 text-[#2AABEE]" />
                  <span className="min-w-0 flex-1 truncate font-medium">{g.title}</span>
                  <span className="text-xs font-semibold text-primary-ink">Ulash</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
