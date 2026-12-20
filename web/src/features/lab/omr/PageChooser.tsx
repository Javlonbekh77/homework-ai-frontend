import { useEffect, useState } from "react";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { cn } from "@/design/ui/cn";
import { labOmr, type OmrRealPage } from "@/data/api/labOmr";
import { t } from "@/i18n";

const u = t.lab;

/** Saqlanayotgan suratning misollari mavjud sahifaga qanchalik oʻxshashi (0..1) */
export function overlap(misols: string[], page: OmrRealPage): number {
  const mine = new Set(misols);
  const theirs = new Set(page.labels.map((l) => l.misol));
  if (!mine.size || !theirs.size) return 0;
  let common = 0;
  mine.forEach((m) => theirs.has(m) && common++);
  return common / Math.min(mine.size, theirs.size);
}

/** "Bu qaysi sahifa?" — oʻxshash sahifalar (kichik surati bilan) yoki yangi sahifa */
export function PageChooser({
  open,
  password,
  candidates,
  nextPage,
  onPick,
  onClose,
}: {
  open: boolean;
  password: string;
  candidates: OmrRealPage[];
  nextPage: number;
  onPick: (page: number | null) => void;
  onClose: () => void;
}) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const urls: string[] = [];
    candidates.forEach((c) => {
      labOmr
        .realThumb(password, c.page)
        .then((url) => {
          urls.push(url);
          if (alive) setThumbs((s) => ({ ...s, [c.page]: url }));
        })
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      urls.forEach((x) => URL.revokeObjectURL(x));
      setThumbs({});
    };
  }, [open, password, candidates]);

  const option = "flex w-full items-center gap-3 rounded-[16px] border-2 border-border bg-surface p-2.5 text-left transition hover:border-primary focus-visible:border-primary focus-visible:outline-none";

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => !v && onClose()}
      title={u.whichPage}
      description={u.whichPageBody}
      footer={<Button variant="ghost" onClick={onClose}>{u.cancel}</Button>}
    >
      <ul className="space-y-2.5">
        {candidates.map((c, i) => (
          <li key={c.page}>
            <button type="button" className={cn(option, i === 0 && "border-primary/60")} onClick={() => onPick(c.page)}>
              <span className="grid h-20 w-16 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-surface-2">
                {thumbs[c.page] ? <img src={thumbs[c.page]} alt="" className="size-full object-cover" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block font-display font-semibold">{u.pageN(c.page)}</span>
                <span className="block truncate text-xs text-muted">{u.pageMeta(c.files.length, c.labels.map((l) => l.misol).join(", "))}</span>
              </span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className={option} onClick={() => onPick(null)}>
            <span className="grid h-20 w-16 shrink-0 place-items-center rounded-[10px] bg-primary-soft text-primary-ink">
              <FilePlus2 className="size-6" />
            </span>
            <span>
              <span className="block font-display font-semibold">{u.newPage(nextPage)}</span>
              <span className="block text-xs text-muted">{u.newPageHint}</span>
            </span>
          </button>
        </li>
      </ul>
    </Dialog>
  );
}
