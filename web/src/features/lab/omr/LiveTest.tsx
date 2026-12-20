import { useEffect, useRef, useState } from "react";
import { Flashlight, ImagePlus, Pause, Play, Video } from "lucide-react";
import { Button } from "@/design/ui/Button";
import { Card, CardHeader } from "@/design/ui/Card";
import { Input } from "@/design/ui/Field";
import { cn } from "@/design/ui/cn";
import { LabError, labOmr, type LiveFrame, type LiveRow } from "@/data/api/labOmr";
import { t } from "@/i18n";

const u = t.lab;
const L = t.lab.live;
const FRAME_SIDE = 1280; // backendga yuboriladigan kadrning uzun tomoni
const INTERVAL = 350; // ms: kadrlar orasidagi eng kam vaqt (javob kelmaguncha yangisi yuborilmaydi)
const UNSURE = 0.6;

type Cam = "idle" | "starting" | "on" | "denied" | "insecure" | "missing";
type Still = { url: string; w: number; h: number };
type Tone = "ok" | "bad" | "unsure" | "read";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Video yoki rasmdan JPEG: uzun tomoni 1280 px, sifat 0.7 */
function toFrame(src: CanvasImageSource, w: number, h: number, canvas: HTMLCanvasElement): Promise<Blob | null> {
  const s = Math.min(1, FRAME_SIDE / Math.max(w, h));
  canvas.width = Math.round(w * s);
  canvas.height = Math.round(h * s);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.7));
}

/** Qator qaysi savolga tegishli: CNN raqami ishonchli boʻlsa — oʻsha, aks holda qator tartibi */
export function questionOf(r: LiveRow, max: number): number {
  return r.number_read && r.number_conf >= 0.8 && r.number_read >= 1 && r.number_read <= max ? r.number_read : r.index;
}

function toneOf(r: LiveRow, q: number, key: string): Tone {
  if (key && q <= key.length) {
    if (r.letter_conf < UNSURE) return "unsure";
    return key[q - 1] === r.letter ? "ok" : "bad";
  }
  return r.letter_conf < UNSURE ? "unsure" : "read";
}

const TONE: Record<Tone, { border: string; pill: string; mark: string }> = {
  ok: { border: "border-success", pill: "bg-success text-white", mark: "✓" },
  bad: { border: "border-ember", pill: "bg-ember text-white", mark: "✗" },
  unsure: { border: "border-gold", pill: "bg-gold text-[#2a1a05]", mark: "?" },
  read: { border: "border-success", pill: "bg-success text-white", mark: "" },
};

function Overlay({ frame, keyStr }: { frame: LiveFrame; keyStr: string }) {
  const max = Math.max(keyStr.length, 100);
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {frame.rows.map((r) => {
        const q = questionOf(r, max);
        const tone = TONE[toneOf(r, q, keyStr)];
        const [x0, y0, x1, y1] = r.letter_box;
        // pozitsiya oʻzgarishi CSS transition bilan silliqlanadi: ramkalar sakramaydi
        return (
          <div key={r.index}>
            <div
              className={cn("absolute rounded-[6px] border-2 transition-all duration-200 ease-out", tone.border)}
              style={{ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` }}
            />
            <span
              className={cn("absolute whitespace-nowrap rounded-full px-1.5 py-px text-[12px] font-bold leading-4 shadow-sm transition-all duration-200 ease-out tnum", tone.pill)}
              style={{ left: `calc(${x1 * 100}% + 4px)`, top: `${((y0 + y1) / 2) * 100}%`, transform: "translateY(-50%)" }}
            >
              {q}:{r.letter}
              {tone.mark && ` ${tone.mark}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function statusOf(frame: LiveFrame | null, error: string | null, paused: boolean): { text: string; tone: "info" | "warn" | "ok" } {
  if (error) return { text: error, tone: "warn" };
  if (paused) return { text: L.paused, tone: "info" };
  if (!frame) return { text: L.place, tone: "info" };
  if (!frame.rows.length) {
    if (frame.quality.too_far) return { text: L.closer, tone: "warn" };
    if (frame.quality.dark) return { text: L.dark, tone: "warn" };
    return { text: L.place, tone: "info" };
  }
  if (frame.quality.dark) return { text: L.dark, tone: "warn" };
  if (frame.quality.blur) return { text: L.blur, tone: "warn" };
  if (frame.quality.too_far) return { text: L.closer, tone: "warn" };
  return { text: L.found(frame.rows.length), tone: "ok" };
}

export function LiveTest({ password, onUnauthorized }: { password: string; onUnauthorized: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState<Cam>("idle");
  const [dims, setDims] = useState({ w: 3, h: 4 });
  const [running, setRunning] = useState(true);
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [still, setStill] = useState<Still | null>(null);
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const [keyRaw, setKeyRaw] = useState("");
  const keyStr = keyRaw.toLowerCase().replace(/[^a-z]/g, "");
  const keyBad = /[^abcd]/.test(keyStr);
  const key = keyBad ? "" : keyStr;
  const keyLen = useRef(0);
  keyLen.current = key.length;

  const stop = () => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  };

  const start = async () => {
    stop();
    if (!window.isSecureContext) return setCam("insecure");
    if (!navigator.mediaDevices?.getUserMedia) return setCam("missing");
    setCam("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      });
      stream.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorch({ available: !!caps.torch, on: false });
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      setCam("on");
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setCam(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "missing");
    }
  };

  useEffect(() => {
    void start();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Kadr oqimi: javob kelgandan keyingina yangi kadr; navbat toʻplanmaydi
  useEffect(() => {
    if (cam !== "on" || !running || still) return;
    let alive = true;
    const ctrl = new AbortController();
    const done: number[] = [];
    void (async () => {
      while (alive) {
        const t0 = performance.now();
        const v = video.current;
        if (document.hidden || !v || !v.videoWidth) {
          await sleep(300);
          continue;
        }
        canvas.current ??= document.createElement("canvas");
        const blob = await toFrame(v, v.videoWidth, v.videoHeight, canvas.current);
        if (!blob) continue;
        try {
          const res = await labOmr.readFrame(password, blob, keyLen.current || undefined, ctrl.signal);
          if (!alive) break;
          setFrame(res);
          setError(null);
          const now = performance.now();
          done.push(now);
          while (done.length && done[0] < now - 3000) done.shift();
          setFps(done.length / 3);
        } catch (e) {
          if (!alive) break;
          if (e instanceof LabError && e.status === 401) return onUnauthorized();
          if (e instanceof LabError && e.status === 429) await sleep(800);
          else {
            setError(e instanceof LabError && e.status === 0 ? L.serverDown : e instanceof Error ? e.message : L.serverDown);
            await sleep(1500);
          }
        }
        const dt = performance.now() - t0;
        if (dt < INTERVAL) await sleep(INTERVAL - dt);
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [cam, running, still, password, onUnauthorized]);

  const togglePause = () => {
    const v = video.current;
    if (running) v?.pause();
    else void v?.play();
    setRunning(!running);
  };

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const on = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      setTorch({ available: true, on });
    } catch {
      setTorch({ available: false, on: false });
    }
  };

  const upload = async (f: File | undefined) => {
    if (!f) return;
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    canvas.current ??= document.createElement("canvas");
    const blob = await toFrame(bmp, bmp.width, bmp.height, canvas.current);
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    if (!blob) return;
    if (still) URL.revokeObjectURL(still.url);
    setStill({ url: URL.createObjectURL(blob), ...size });
    setFrame(null);
    try {
      setFrame(await labOmr.readFrame(password, blob, key.length || undefined));
      setError(null);
    } catch (e) {
      if (e instanceof LabError && e.status === 401) return onUnauthorized();
      setError(e instanceof Error && e.message !== "network" ? e.message : L.serverDown);
    }
  };

  const backToLive = () => {
    if (still) URL.revokeObjectURL(still.url);
    setStill(null);
    setFrame(null);
    setRunning(true);
    void video.current?.play();
  };

  const status = statusOf(frame, error, !running && !still);
  const camMessage = cam === "denied" ? u.cameraDenied : cam === "insecure" ? u.cameraInsecure : cam === "missing" ? u.cameraMissing : null;
  const aspect = still ? `${still.w} / ${still.h}` : `${dims.w} / ${dims.h}`;

  const rows = frame ? [...frame.rows].sort((a, b) => a.index - b.index) : [];
  const max = Math.max(key.length, 100);
  const scored = key ? rows.map((r) => ({ q: questionOf(r, max), r })).filter((x) => x.q <= key.length) : [];
  const correct = scored.filter((x) => key[x.q - 1] === x.r.letter).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="p-3 md:p-5">
        <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-[18px] bg-[#120d0a]" style={{ aspectRatio: aspect }}>
          <video
            ref={video}
            playsInline
            muted
            onLoadedMetadata={(e) => setDims({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
            className={cn("absolute inset-0 size-full object-fill", still && "invisible")}
            aria-label={u.camera}
          />
          {still && <img src={still.url} alt={u.imageAlt} className="absolute inset-0 size-full object-fill" />}
          {frame && <Overlay frame={frame} keyStr={key} />}
          {cam !== "on" && !still && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">
              {camMessage ?? u.cameraStarting}
            </div>
          )}
          {/* holat chipi: bitta, eng muhim koʻrsatma */}
          <div className="absolute inset-x-0 bottom-3 flex justify-center px-3">
            <span
              role="status"
              className={cn(
                "max-w-full truncate rounded-full px-3 py-1.5 text-[13px] font-semibold backdrop-blur",
                status.tone === "ok" ? "bg-success/85 text-white" : status.tone === "warn" ? "bg-gold/90 text-[#2a1a05]" : "bg-[#2a1d15]/80 text-white",
              )}
            >
              {status.text}
              {frame && !still && running && ` · ${L.ms(frame.ms)} · ${L.fps(fps)}`}
              {frame && still && ` · ${L.ms(frame.ms)}`}
            </span>
          </div>
        </div>

        <div className="mx-auto mt-3 flex max-w-md flex-wrap justify-center gap-2">
          {still ? (
            <Button icon={<Video className="size-4" />} onClick={backToLive}>{L.backToLive}</Button>
          ) : cam === "on" ? (
            <Button variant={running ? "secondary" : "fire"} icon={running ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={togglePause}>
              {running ? L.pause : L.resume}
            </Button>
          ) : (
            <Button icon={<Video className="size-4" />} onClick={() => void start()}>{L.start}</Button>
          )}
          {torch.available && !still && (
            <Button variant={torch.on ? "fire" : "secondary"} aria-pressed={torch.on} icon={<Flashlight className="size-4" />} onClick={() => void toggleTorch()}>
              {L.torch}
            </Button>
          )}
          <Button variant="secondary" icon={<ImagePlus className="size-4" />} onClick={() => fileInput.current?.click()}>{L.upload}</Button>
          <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </Card>

      <aside className="space-y-5">
        <Card className="p-4 md:p-5">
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

        <Card className="p-4 md:p-5">
          <CardHeader title={key ? L.score(correct, key.length) : L.found(rows.length)} className="mb-3" />
          {rows.length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2 font-medium">{L.colQ}</th>
                  <th className="pb-2 font-medium">{L.colNum}</th>
                  <th className="pb-2 font-medium">{L.colLetter}</th>
                  {key && <th className="pb-2 font-medium">{L.colKey}</th>}
                </tr>
              </thead>
              <tbody className="tnum">
                {rows.map((r) => {
                  const q = questionOf(r, max);
                  const tone = toneOf(r, q, key);
                  return (
                    <tr key={r.index} className="border-t border-border">
                      <td className="py-1.5 font-semibold">{q}</td>
                      <td className="py-1.5 text-muted">
                        {r.number_read ?? "—"} <span className="text-xs">({Math.round(r.number_conf * 100)}%)</span>
                      </td>
                      <td className="py-1.5">
                        <span className={cn("mr-1.5 inline-block min-w-6 rounded-full px-1.5 text-center text-xs font-bold", TONE[tone].pill)}>
                          {r.letter}
                          {TONE[tone].mark && ` ${TONE[tone].mark}`}
                        </span>
                        <span className={cn("text-xs", r.letter_conf < UNSURE ? "font-semibold text-gold-ink" : "text-muted")}>
                          {Math.round(r.letter_conf * 100)}%
                        </span>
                      </td>
                      {key && <td className="py-1.5 font-semibold">{q <= key.length ? key[q - 1] : "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted">{L.empty}</p>
          )}
        </Card>
      </aside>
    </div>
  );
}
