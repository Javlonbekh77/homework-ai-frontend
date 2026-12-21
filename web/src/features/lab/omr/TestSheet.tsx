import { useRef, useState } from "react";
import { Camera, ImagePlus, Plus, ScanLine } from "lucide-react";
import { Uchqun } from "@/design/Uchqun";
import { Button } from "@/design/ui/Button";
import { Card, CardHeader } from "@/design/ui/Card";
import { Input } from "@/design/ui/Field";
import { Skeleton } from "@/design/ui/Skeleton";
import { cn } from "@/design/ui/cn";
import { LabError, labOmr, type LetterModel, type SheetPair, type SheetResult } from "@/data/api/labOmr";
import { t } from "@/i18n";
import { fileToJpeg } from "./CameraCapture";

const u = t.lab;
const L = t.lab.live;
const UNSURE = 0.6;
const MODEL_KEY = "smartcheck.lab.letterModel2"; // yangi kalit: endi standart — v2

type Tone = "ok" | "bad" | "unsure" | "read";

const TONE: Record<Tone, { border: string; pill: string; mark: string }> = {
  ok: { border: "border-success", pill: "bg-success text-white", mark: "✓" },
  bad: { border: "border-ember", pill: "bg-ember text-white", mark: "✗" },
  unsure: { border: "border-gold", pill: "bg-gold text-[#2a1a05]", mark: "?" },
  read: { border: "border-success", pill: "bg-success text-white", mark: "" },
};

function toneOf(p: SheetPair, key: string): Tone {
  if (p.letter_conf < UNSURE) return "unsure";
  if (key && p.number && p.number <= key.length) return key[p.number - 1] === p.letter ? "ok" : "bad";
  return "read";
}

const pctBox = ([x0, y0, x1, y1]: number[]) => ({
  left: `${x0 * 100}%`,
  top: `${y0 * 100}%`,
  width: `${(x1 - x0) * 100}%`,
  height: `${(y1 - y0) * 100}%`,
});

function Overlay({ res, keyStr }: { res: SheetResult; keyStr: string }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {res.lone.map((b, i) => (
        <div key={`l${i}`} className="absolute rounded-[4px] border-2 border-dashed border-white/70" style={pctBox(b)} />
      ))}
      {res.pairs.map((p, i) => {
        const tone = TONE[toneOf(p, keyStr)];
        const [, y0, x1, y1] = p.box;
        return (
          <div key={i}>
            {/* butun juft (son + harf) - ingichka ramka, harf - qalin rangli ramka */}
            <div className="absolute rounded-[6px] border border-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.25)]" style={pctBox(p.box)} />
            <div className={cn("absolute rounded-[5px] border-2", tone.border)} style={pctBox(p.letter_box)} />
            <span
              className={cn("absolute whitespace-nowrap rounded-full px-1.5 py-px text-[12px] font-bold leading-4 shadow-sm tnum", tone.pill)}
              style={{ left: `calc(${x1 * 100}% + 4px)`, top: `${((y0 + y1) / 2) * 100}%`, transform: "translateY(-50%)" }}
            >
              {p.number ?? "?"}:{p.letter}
              {tone.mark && ` ${tone.mark}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function warningsOf(res: SheetResult, key: string): string[] {
  const out: string[] = [];
  const seen = new Map<number, number>();
  res.pairs.forEach((p) => p.number && seen.set(p.number, (seen.get(p.number) ?? 0) + 1));
  seen.forEach((n, q) => n > 1 && out.push(L.dupNumber(q)));
  const noNum = res.pairs.filter((p) => p.number === null).length;
  if (noNum) out.push(L.noNumber(noNum));
  if (key) {
    const missing = [...key].map((_, i) => i + 1).filter((q) => !seen.has(q));
    if (missing.length) out.push(L.missing(missing.join(", ")));
  }
  if (res.lone.length) out.push(L.lone(res.lone.length));
  return out;
}

export function TestSheet({ password, onUnauthorized }: { password: string; onUnauthorized: () => void }) {
  const camInput = useRef<HTMLInputElement>(null);
  const galInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ url: string; blob: Blob; res: SheetResult } | null>(null);
  const [model, setModelState] = useState<LetterModel>(() => (localStorage.getItem(MODEL_KEY) === "v1" ? "v1" : "v2"));
  const [keyRaw, setKeyRaw] = useState("");
  const keyStr = keyRaw.toLowerCase().replace(/[^a-z]/g, "");
  const keyBad = /[^abcd]/.test(keyStr);
  const key = keyBad ? "" : keyStr;

  const send = async (blob: Blob, m: LetterModel) => {
    setBusy(true);
    setError(null);
    try {
      const res = await labOmr.testSheet(password, blob, m);
      setShot((prev) => {
        if (prev && prev.blob === blob) return { ...prev, res };
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: URL.createObjectURL(blob), blob, res };
      });
    } catch (e) {
      if (e instanceof LabError && e.status === 401) return onUnauthorized();
      setError(e instanceof LabError && e.status === 0 ? u.network : e instanceof Error ? e.message : L.failed);
    } finally {
      setBusy(false);
    }
  };

  const read = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      await send(await fileToJpeg(f), model);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : L.failed);
    }
  };

  // model almashtirilsa, oʻsha rasm qayta oʻqiladi — ikkalasini bir rasmda solishtirish uchun
  const setModel = (m: LetterModel) => {
    setModelState(m);
    localStorage.setItem(MODEL_KEY, m);
    if (shot && !busy) void send(shot.blob, m);
  };

  const reset = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    setError(null);
  };

  const pairs = shot?.res.pairs ?? [];
  const scored = key ? pairs.filter((p) => p.number && p.number <= key.length) : [];
  const correct = scored.filter((p) => key[p.number! - 1] === p.letter).length;
  const warnings = shot ? warningsOf(shot.res, key) : [];
  const pickers = (
    <>
      <input ref={camInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={galInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="p-3 md:p-5">
        {pickers}
        {busy ? (
          <div className="mx-auto max-w-md space-y-3" aria-busy>
            <Skeleton className="aspect-[3/4] w-full rounded-[18px]" />
            <p className="flex items-center justify-center gap-2 text-sm font-medium text-muted"><ScanLine className="size-4 animate-pulse" />{L.reading}</p>
          </div>
        ) : shot ? (
          <>
            <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-[18px] bg-[#120d0a]" style={{ aspectRatio: `${shot.res.width} / ${shot.res.height}` }}>
              <img src={shot.url} alt={u.imageAlt} className="absolute inset-0 size-full object-fill" />
              <Overlay res={shot.res} keyStr={key} />
            </div>
            <div className="mx-auto mt-3 flex max-w-xl flex-wrap justify-center gap-2">
              <Button variant="fire" icon={<Camera className="size-4" />} onClick={() => camInput.current?.click()}>{L.shoot}</Button>
              <Button variant="secondary" icon={<ImagePlus className="size-4" />} onClick={() => galInput.current?.click()}>{L.gallery}</Button>
              <Button variant="ghost" icon={<Plus className="size-4" />} onClick={reset}>{L.newPhoto}</Button>
            </div>
          </>
        ) : (
          <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-10 text-center">
            <Uchqun mood={error ? "sleepy" : "happy"} size={88} />
            {error ? (
              <>
                <p className="font-semibold">{L.failed}</p>
                <p className="text-sm text-muted">{error}</p>
              </>
            ) : (
              <p className="text-sm text-muted">{L.dropHint}</p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="fire" size="lg" icon={<Camera className="size-5" />} onClick={() => camInput.current?.click()}>{L.shoot}</Button>
              <Button variant="secondary" size="lg" icon={<ImagePlus className="size-5" />} onClick={() => galInput.current?.click()}>{L.gallery}</Button>
            </div>
          </div>
        )}
      </Card>

      <aside className="space-y-5">
        <Card className="p-4 md:p-5">
          <p className="mb-2 text-sm font-semibold">{L.modelLabel}</p>
          <div role="radiogroup" aria-label={L.modelLabel} className="grid grid-cols-2 gap-1 rounded-[14px] bg-surface-2 p-1">
            {(["v1", "v2"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={model === m}
                disabled={busy}
                onClick={() => setModel(m)}
                className={cn(
                  "h-10 rounded-[10px] text-sm font-semibold transition-colors",
                  model === m ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
                )}
              >
                {m === "v1" ? L.modelV1 : L.modelV2}
              </button>
            ))}
          </div>
          <p className="mt-2 mb-4 text-xs text-muted">{L.modelHint}</p>
          <Input
            label={L.keyLabel}
            placeholder={L.keyPlaceholder}
            value={keyRaw}
            onChange={(e) => setKeyRaw(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={keyBad || undefined}
          />
          <p className={cn("mt-2 text-xs", keyBad ? "font-semibold text-ember-ink" : "text-muted")}>{keyBad ? L.keyBad : L.keyHint}</p>
          <ul className="mt-4 grid grid-cols-2 gap-2 text-xs text-muted">
            {(key ? (["ok", "bad", "unsure"] as const) : (["read", "unsure"] as const)).map((k) => (
              <li key={k} className="flex items-center gap-2">
                <span className={cn("inline-block size-3 rounded-[3px] border-2", TONE[k].border)} />
                {k === "ok" ? L.legendOk : k === "bad" ? L.legendBad : k === "unsure" ? L.legendUnsure : L.legendRead}
              </li>
            ))}
          </ul>
        </Card>

        {shot && (
          <Card className="p-4 md:p-5">
            <CardHeader
              title={key ? L.score(correct, key.length) : L.pairs(pairs.length)}
              subtitle={`${L.ms(shot.res.ms)} · ${pairs.some((p) => p.by === "v2") ? L.byV2 : pairs[0]?.by === "rules" ? L.byRules : L.byCnn}`}
              className="mb-3"
            />
            {warnings.length > 0 && (
              <ul className="mb-3 space-y-1 rounded-[12px] bg-gold-soft p-3 text-xs font-medium text-gold-ink">
                {warnings.map((w) => <li key={w}>• {w}</li>)}
              </ul>
            )}
            {pairs.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-2 font-medium">{L.colQ}</th>
                    <th className="pb-2 font-medium">{L.colLetter}</th>
                    {key && <th className="pb-2 font-medium">{L.colKey}</th>}
                  </tr>
                </thead>
                <tbody className="tnum">
                  {pairs.map((p, i) => {
                    const tone = toneOf(p, key);
                    return (
                      <tr key={i} className="border-t border-border">
                        <td className="py-1.5">
                          <span className="font-semibold">{p.number ?? "?"}</span>{" "}
                          <span className={cn("text-xs", p.number_conf < 0.8 ? "font-semibold text-gold-ink" : "text-muted")}>({Math.round(p.number_conf * 100)}%)</span>
                        </td>
                        <td className="py-1.5">
                          <span className={cn("mr-1.5 inline-block min-w-6 rounded-full px-1.5 text-center text-xs font-bold", TONE[tone].pill)}>
                            {p.letter}
                            {TONE[tone].mark && ` ${TONE[tone].mark}`}
                          </span>
                          <span className={cn("text-xs", p.letter_conf < UNSURE ? "font-semibold text-gold-ink" : "text-muted")}>
                            {Math.round(p.letter_conf * 100)}%
                          </span>
                          {p.v1_letter && p.v1_letter !== p.letter && (
                            <span className="ml-1.5 text-xs font-semibold text-gold-ink">{L.oldLetter(p.v1_letter)}</span>
                          )}
                        </td>
                        {key && <td className="py-1.5 font-semibold">{p.number && p.number <= key.length ? key[p.number - 1] : "—"}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted">{L.empty}</p>
            )}
          </Card>
        )}
      </aside>
    </div>
  );
}
