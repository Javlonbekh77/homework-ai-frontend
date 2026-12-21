/**
 * Nazorat ishi (qo'lda yozilgan yechimlar): rasm -> lokal AI matnga o'tkazadi -> hisob va
 * tenglamalarni server kodi tekshiradi. Har bir qator: ✅ to'g'ri, ❌ xato (to'g'risi bilan), yoki matn.
 */
import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Plus, Sparkles } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import { Button } from "@/design/ui/Button";
import { Card } from "@/design/ui/Card";
import { Skeleton } from "@/design/ui/Skeleton";
import { cn } from "@/design/ui/cn";
import { LabError, labOmr, writtenServer, type WrittenProblem, type WrittenResult, type WrittenRow } from "@/data/api/labOmr";
import { t } from "@/i18n";
import { fileToJpeg } from "./CameraCapture";

const u = t.lab;
const W = t.lab.written;

export function WrittenWork({ password, onUnauthorized }: { password: string; onUnauthorized: () => void }) {
  const camInput = useRef<HTMLInputElement>(null);
  const galInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ url: string; res: WrittenResult } | null>(null);

  // AI 10-60 s o'qiydi: o'tgan vaqtni ko'rsatamiz, foydalanuvchi "qotib qoldi" deb o'ylamasin
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [busy]);

  const read = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await fileToJpeg(f);
      const res = await labOmr.written(password, blob);
      setShot((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: URL.createObjectURL(blob), res };
      });
    } catch (e) {
      if (e instanceof LabError && e.status === 401) return onUnauthorized();
      setError(
        e instanceof LabError && e.status === 503 ? W.noAi
        : e instanceof LabError && e.status === 0 ? W.noLink
        : e instanceof Error ? e.message : W.failed,
      );
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    setError(null);
  };

  const pickers = (
    <>
      <input ref={camInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={galInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
  const buttons = (
    <div className="flex flex-wrap justify-center gap-2">
      <Button variant="fire" icon={<Camera className="size-4" />} onClick={() => camInput.current?.click()}>{W.shoot}</Button>
      <Button variant="secondary" icon={<ImagePlus className="size-4" />} onClick={() => galInput.current?.click()}>{W.gallery}</Button>
      {shot && <Button variant="ghost" icon={<Plus className="size-4" />} onClick={reset}>{W.newPhoto}</Button>}
    </div>
  );

  if (busy) {
    return (
      <Card className="p-4 md:p-6">
        <div className="mx-auto max-w-md space-y-3" aria-busy>
          <Skeleton className="aspect-[3/4] w-full rounded-[18px]" />
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-muted">
            <Sparkles className="size-4 animate-pulse" />
            {W.reading(secs)}
          </p>
        </div>
      </Card>
    );
  }

  if (!shot) {
    return (
      <Card className="p-4 md:p-6">
        {pickers}
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
          <Uchqun mood={error ? "sleepy" : "happy"} size={88} />
          {error ? (
            <>
              <p className="font-semibold">{W.failed}</p>
              <p className="text-sm text-muted">{error}</p>
            </>
          ) : (
            <p className="text-sm text-muted">{W.hint}</p>
          )}
          {buttons}
          <p className="text-xs text-muted">{W.privacy}</p>
          <p className="break-all text-[11px] text-muted">{W.server(writtenServer())}</p>
        </div>
      </Card>
    );
  }

  const { res } = shot;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {pickers}
      <Card className="p-3 md:p-5">
        <img src={shot.url} alt={u.imageAlt} className="mx-auto max-h-[70vh] w-auto rounded-[18px]" />
        <div className="mt-3">{buttons}</div>
      </Card>
      <div className="space-y-5">
      <Card className="p-4 md:p-5">
        <p className="font-display text-2xl font-bold">{W.score(res.score.correct, res.score.total)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {res.score.wrong > 0 && <span className="rounded-full bg-ember px-2.5 py-1 font-semibold text-white">{W.wrongN(res.score.wrong)}</span>}
          {res.score.unclear > 0 && <span className="rounded-full bg-gold px-2.5 py-1 font-semibold text-[#2a1a05]">{W.unclearN(res.score.unclear)}</span>}
          <span className="text-muted">{W.meta(res.rows.length, Math.round(res.ms / 1000))}</span>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {res.problems.map((p) => (
            <Problem key={p.number + p.rows[0]} p={p} />
          ))}
        </ul>
      </Card>
      <Card className="p-4 md:p-5">
        <p className="text-sm font-semibold">{W.lines}</p>
        <ul className="mt-2 divide-y divide-border">
          {res.rows.map((r, i) => (
            <Row key={i} r={r} />
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{W.legend}</p>
      </Card>
      </div>
    </div>
  );
}

function Row({ r }: { r: WrittenRow }) {
  const mark = r.ok === true ? "✅" : r.ok === false ? "❌" : r.kind === "equation" ? "📝" : "";
  return (
    <li className={cn("flex items-start gap-2 py-2", r.ok === false && "bg-ember/5")}>
      <span className="w-6 shrink-0 text-center" aria-hidden>{mark}</span>
      <div className="min-w-0 flex-1">
        <p className={cn("break-words font-mono text-sm", r.kind === "text" && "font-sans text-muted")}>{r.text}</p>
        {r.note && <p className={cn("text-xs", r.ok === false ? "font-semibold text-ember-ink" : "text-muted")}>{W.notes[r.note] ?? r.note}</p>}
      </div>
      <span className="sr-only">{r.ok === true ? W.ok : r.ok === false ? W.wrong : ""}</span>
    </li>
  );
}

const VERDICT = {
  correct: { mark: "✅", cls: "" },
  wrong: { mark: "❌", cls: "bg-ember/5" },
  unclear: { mark: "❓", cls: "bg-gold/10" },
} as const;

function Problem({ p }: { p: WrittenProblem }) {
  const v = VERDICT[p.verdict];
  return (
    <li className={cn("flex items-start gap-2 rounded-lg px-1 py-2", v.cls)}>
      <span className="w-6 shrink-0 text-center" aria-hidden>{v.mark}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {W.problem(p.number)} — {W.verdict[p.verdict]}
          <span className={cn("ml-2 rounded-full px-1.5 py-0.5 text-[11px] font-medium", p.by === "ai" ? "bg-violet/15 text-violet-ink" : "bg-border text-muted")}>
            {p.by === "ai" ? W.byAi : W.byCode}
          </span>
        </p>
        {p.reason && <p className="break-words text-xs text-muted">{W.notes[p.reason] ?? p.reason}</p>}
      </div>
    </li>
  );
}
