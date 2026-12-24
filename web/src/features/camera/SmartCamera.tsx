/**
 * Aqlli kamera: rasmga olishdan OLDIN kadrni jonli tekshiradi va maslahat beradi
 * (yorugʻlik, yaltirash, tiniqlik, yozuv oʻlchami/masofa, telefon qiyshiqligi).
 * Hammasi joyida boʻlsa ramka yashil boʻladi va (Avto yoqilgan boʻlsa) oʻzi rasmga oladi.
 * Rasmga ham, tahlilga ham faqat ramka ichi olinadi — atrofdagi stol va qoʻllar tushmaydi.
 * Rasm hech qayerga yuborilmaydi — tahlil brauzerning oʻzida.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Flashlight, FlashlightOff, ImagePlus, RotateCcw, Sparkles, X } from "lucide-react";
import { grab, issues as findIssues, measure, scores, smooth, checkFile, type IssueCode, type Metrics } from "./quality";
import { frameCrop, type Crop } from "./frame";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const tc = t.camera;
const MAX_SIDE = 2000;
const STABLE_MS = 1300;
/** ustuvorlik: eng muhim muammo birinchi aytiladi */
const ORDER: IssueCode[] = ["noPage", "dark", "bright", "glare", "far", "close", "tilt", "blur"];

type CamState = "starting" | "on" | "denied" | "missing";

/** iOS: telefon qiyshiqligini oʻqish uchun ruxsat — faqat bosish ichida soʻraladi */
export function requestMotion() {
  const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  if (D?.requestPermission) void D.requestPermission().catch(() => {});
}

function useTilt() {
  const [tilt, setTilt] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      // telefon stol ustidagi daftarga qaragan: ekran tepaga, beta≈0, gamma≈0
      setTilt(Math.round(Math.hypot(e.beta, e.gamma)));
    };
    window.addEventListener("deviceorientation", on);
    return () => window.removeEventListener("deviceorientation", on);
  }, []);
  return tilt;
}

async function frameToFile(v: HTMLVideoElement, r: Crop): Promise<File> {
  const scale = Math.min(1, MAX_SIDE / Math.max(r.w, r.h));
  const c = document.createElement("canvas");
  c.width = Math.round(r.w * scale);
  c.height = Math.round(r.h * scale);
  c.getContext("2d")!.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.9));
  return new File([blob], `sahifa-${Date.now()}.jpg`, { type: "image/jpeg" });
}

function Meter({ label, v }: { label: string; v: number }) {
  const col = v > 0.75 ? "#22C38E" : v > 0.45 ? "#F5A524" : "#FF5A5A";
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
        <motion.div className="h-full rounded-full" animate={{ width: `${Math.max(8, v * 100)}%`, backgroundColor: col }} transition={{ duration: 0.25 }} />
      </div>
      <span className="truncate text-[11px] font-semibold text-white/80">{label}</span>
    </div>
  );
}

export function SmartCamera({ open, onClose, onFiles, multiple = false }: { open: boolean; onClose: () => void; onFiles: (files: File[]) => void; multiple?: boolean }) {
  if (!open) return null;
  return createPortal(<CameraView onClose={onClose} onFiles={onFiles} multiple={multiple} />, document.body);
}

function CameraView({ onClose, onFiles, multiple }: { onClose: () => void; onFiles: (files: File[]) => void; multiple: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const small = useRef<HTMLCanvasElement | null>(null);
  const prevM = useRef<Metrics | null>(null);
  const goodSince = useRef<number | null>(null);
  const native = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<CamState>("starting");
  const [m, setM] = useState<Metrics | null>(null);
  const [auto, setAuto] = useState(true);
  const [hold, setHold] = useState(0);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [shot, setShot] = useState<{ file: File; url: string; issues: IssueCode[] | null } | null>(null);
  const [pages, setPages] = useState<File[]>([]);
  const [flash, setFlash] = useState(0);
  const tilt = useTilt();

  // kamera
  useEffect(() => {
    let dead = false;
    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setState("missing");
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
        });
        if (dead) return s.getTracks().forEach((tr) => tr.stop());
        stream.current = s;
        const tr = s.getVideoTracks()[0];
        const caps = (tr.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };
        if (caps.torch) setTorch(false);
        if (caps.focusMode?.includes("continuous")) void tr.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setState("on");
      } catch (e) {
        if (dead) return;
        setState(e instanceof DOMException && e.name === "NotAllowedError" ? "denied" : "missing");
      }
    })();
    return () => {
      dead = true;
      stream.current?.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
    };
  }, []);

  // orqa fonda sahifa aylanmasin
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const tiltNow = useRef(tilt);
  tiltNow.current = tilt;
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const list = m ? findIssues(m, tilt) : (["noPage"] as IssueCode[]);
  const good = state === "on" && !!m && list.length === 0;

  /** ramka ichi — video piksellarida */
  const crop = useCallback(() => {
    const v = video.current;
    const f = frame.current;
    if (!v || !f || !v.videoWidth) return null;
    return frameCrop(v.videoWidth, v.videoHeight, v.getBoundingClientRect(), f.getBoundingClientRect());
  }, []);

  const take = useCallback(async () => {
    const v = video.current;
    const r = crop();
    if (!v || !r) return;
    setFlash((f) => f + 1);
    goodSince.current = null;
    setHold(0);
    const file = await frameToFile(v, r);
    const url = URL.createObjectURL(file);
    setShot({ file, url, issues: null });
    void checkFile(file).then((iss) => setShot((s) => (s && s.file === file ? { ...s, issues: iss } : s)));
  }, [crop]);

  // jonli tahlil: ~4 marta soniyada
  useEffect(() => {
    if (state !== "on" || shot) return;
    const id = window.setInterval(() => {
      const v = video.current;
      const r = crop();
      if (!v || !r) return;
      small.current ??= document.createElement("canvas");
      const { g, w, h } = grab(v, r.w, r.h, small.current, r);
      const mm = smooth(prevM.current, measure(g, w, h));
      prevM.current = mm;
      setM(mm);
      const ok = findIssues(mm, tiltNow.current).length === 0;
      const now = performance.now();
      if (!ok) {
        goodSince.current = null;
        setHold(0);
        return;
      }
      goodSince.current ??= now;
      const p = Math.min(1, (now - goodSince.current) / STABLE_MS);
      setHold(p);
      if (p >= 1 && autoRef.current) void take();
    }, 240);
    return () => window.clearInterval(id);
  }, [state, shot, take, crop]);

  const toggleTorch = () => {
    const tr = stream.current?.getVideoTracks()[0];
    if (!tr || torch === null) return;
    const next = !torch;
    void tr.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setTorch(next)).catch(() => {});
  };

  const finish = (files: File[]) => {
    if (files.length) onFiles(files);
    onClose();
  };
  const keep = (more: boolean) => {
    if (!shot) return;
    const all = [...pages, shot.file];
    setShot(null);
    prevM.current = null;
    setM(null);
    if (more) setPages(all);
    else finish(all);
  };
  const retake = () => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    prevM.current = null;
    setM(null);
  };

  const sc = m ? scores(m, tilt) : null;
  const first = ORDER.find((c) => list.includes(c));
  const tip = good ? (auto && hold > 0 ? tc.tip.hold : tc.tip.good) : tc.tip[first ?? "noPage"];
  const frameCol = !m ? "rgba(255,255,255,0.7)" : good ? "#22C38E" : list.some((c) => c === "dark" || c === "blur" || c === "noPage") ? "#FF5A5A" : "#F5A524";

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-black text-white" role="dialog" aria-label={tc.title}>
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />

      {/* ramka: daftar sahifasi nisbati, burchaklar rangi holatga qarab */}
      {state === "on" && !shot && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div ref={frame} className="relative aspect-[148/210] w-[min(82vw,60vh)]" style={{ boxShadow: "0 0 0 100vmax rgba(0,0,0,0.38)", borderRadius: 18 }}>
            {[
              "left-0 top-0 border-l-4 border-t-4 rounded-tl-[18px]",
              "right-0 top-0 border-r-4 border-t-4 rounded-tr-[18px]",
              "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-[18px]",
              "right-0 bottom-0 border-r-4 border-b-4 rounded-br-[18px]",
            ].map((c) => (
              <motion.span key={c} className={cn("absolute size-12", c)} animate={{ borderColor: frameCol, scale: good ? 1.04 : 1 }} transition={{ duration: 0.25 }} />
            ))}
            {good && <motion.div className="absolute inset-0 rounded-[18px]" initial={{ opacity: 0 }} animate={{ opacity: [0.25, 0.08, 0.25] }} transition={{ duration: 1.2, repeat: Infinity }} style={{ boxShadow: "inset 0 0 40px #22C38E" }} />}
          </div>
        </div>
      )}

      {/* yuqori: yopish, sarlavha, chiroq */}
      <div className="relative z-10 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-3 pb-6 pt-[max(12px,env(safe-area-inset-top))]">
        <button type="button" onClick={() => finish(pages)} aria-label={tc.close} className="grid size-11 place-items-center rounded-full bg-black/45 backdrop-blur">
          <X className="size-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate font-display text-[15px] font-semibold">{tc.title}</p>
          {multiple && pages.length > 0 && <p className="text-[12px] text-white/70">{tc.pages(pages.length)}</p>}
        </div>
        {torch !== null ? (
          <button type="button" onClick={toggleTorch} aria-label={tc.torch} className={cn("grid size-11 place-items-center rounded-full backdrop-blur", torch ? "bg-[#FFC531] text-black" : "bg-black/45")}>
            {torch ? <Flashlight className="size-5" /> : <FlashlightOff className="size-5" />}
          </button>
        ) : (
          <span className="size-11" />
        )}
      </div>

      {/* mini-koʻrsatkichlar */}
      {state === "on" && !shot && (
        <div className="relative z-10 mx-auto flex w-[min(92vw,420px)] gap-3 rounded-[16px] bg-black/45 px-4 py-2.5 backdrop-blur">
          <Meter label={tc.m.light} v={sc?.light ?? 0} />
          <Meter label={tc.m.sharp} v={sc?.sharp ?? 0} />
          <Meter label={tc.m.size} v={sc?.size ?? 0} />
          {tilt !== null && <Meter label={tc.m.level} v={sc?.level ?? 0} />}
        </div>
      )}

      <div className="flex-1" />

      {/* maslahat */}
      {state === "on" && !shot && (
        <div className="relative z-10 flex justify-center px-4 pb-3">
          <AnimatePresence mode="wait">
            <motion.p
              key={tip}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className={cn("max-w-md rounded-[16px] px-4 py-2.5 text-center text-[15px] font-semibold shadow-lg backdrop-blur", good ? "bg-[#0E7A57]/90" : "bg-black/65")}
              aria-live="polite"
            >
              {tip}
            </motion.p>
          </AnimatePresence>
        </div>
      )}

      {/* holat xabarlari */}
      {state !== "on" && (
        <div className="absolute inset-0 z-10 grid place-items-center p-8 text-center">
          {state === "starting" ? (
            <p className="text-white/80">{tc.starting}</p>
          ) : (
            <div className="max-w-sm">
              <p className="text-[15px] leading-snug text-white/85">{state === "denied" ? tc.denied : tc.missing}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => native.current?.click()} className="rounded-full bg-white px-5 py-2.5 font-semibold text-black">
                  {tc.openNative}
                </button>
                <button type="button" onClick={() => gallery.current?.click()} className="rounded-full bg-white/15 px-5 py-2.5 font-semibold">
                  {tc.gallery}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* pastki panel: galereya, tugma, avto */}
      {!shot && (
        <div className="relative z-10 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent px-6 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
          <button type="button" onClick={() => gallery.current?.click()} aria-label={tc.gallery} className="flex w-16 flex-col items-center gap-1 text-[11px] font-semibold text-white/85">
            <span className="grid size-11 place-items-center rounded-full bg-white/15">
              <ImagePlus className="size-5" />
            </span>
            {tc.gallery}
          </button>
          <button type="button" onClick={() => void take()} disabled={state !== "on"} aria-label={tc.shutter} className="relative grid size-[78px] place-items-center disabled:opacity-40">
            <svg viewBox="0 0 78 78" className="absolute inset-0 -rotate-90">
              <circle cx="39" cy="39" r="36" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="4" />
              <motion.circle cx="39" cy="39" r="36" fill="none" stroke="#22C38E" strokeWidth="4" strokeLinecap="round" strokeDasharray={2 * Math.PI * 36} animate={{ strokeDashoffset: 2 * Math.PI * 36 * (1 - (auto ? hold : good ? 1 : 0)) }} transition={{ duration: 0.22 }} />
            </svg>
            <motion.span className="size-[62px] rounded-full" animate={{ backgroundColor: good ? "#22C38E" : "#FFFFFF", scale: good ? 1 : 0.94 }} />
          </button>
          <button type="button" onClick={() => setAuto((a) => !a)} aria-pressed={auto} title={tc.autoHint} className="flex w-16 flex-col items-center gap-1 text-[11px] font-semibold text-white/85">
            <span className={cn("grid size-11 place-items-center rounded-full", auto ? "bg-[#22C38E] text-white" : "bg-white/15")}>
              <Sparkles className="size-5" />
            </span>
            {tc.auto}
          </button>
        </div>
      )}

      {/* chaqnash */}
      <AnimatePresence>
        {flash > 0 && <motion.div key={flash} className="pointer-events-none absolute inset-0 z-20 bg-white" initial={{ opacity: 0.85 }} animate={{ opacity: 0 }} transition={{ duration: 0.35 }} />}
      </AnimatePresence>

      {/* koʻrib chiqish */}
      <AnimatePresence>
        {shot && (
          <motion.div className="absolute inset-0 z-30 flex flex-col bg-black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <p className="px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))] text-center font-display text-[16px] font-semibold">{tc.review}</p>
            <div className="relative min-h-0 flex-1 px-4">
              <img src={shot.url} alt="" className="h-full w-full object-contain" />
            </div>
            <div className="px-4 pt-3 text-center text-[14px] font-semibold">
              {shot.issues === null ? (
                <span className="text-white/60">…</span>
              ) : shot.issues.length === 0 ? (
                <span className="text-[#6EE7B7]">{tc.reviewOk}</span>
              ) : (
                <div className="mx-auto max-w-md rounded-[14px] bg-[#F5A524]/15 px-3 py-2 text-[#FFD29A]">
                  {tc.reviewWarn}
                  {shot.issues.map((c) => (
                    <div key={c} className="mt-0.5 font-medium">
                      {tc.tip[c]}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2 px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
              <button type="button" onClick={retake} className="inline-flex h-12 items-center gap-2 rounded-full bg-white/15 px-5 font-semibold">
                <RotateCcw className="size-4" /> {tc.retake}
              </button>
              {multiple && (
                <button type="button" onClick={() => keep(true)} className="inline-flex h-12 items-center gap-2 rounded-full bg-white/15 px-5 font-semibold">
                  + {tc.more}
                </button>
              )}
              <button type="button" onClick={() => keep(false)} className="inline-flex h-12 items-center gap-2 rounded-full bg-[#22C38E] px-6 font-semibold">
                <Check className="size-4" /> {multiple && pages.length ? tc.done(pages.length + 1) : tc.use}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {multiple && pages.length > 0 && !shot && (
        <button type="button" onClick={() => finish(pages)} className="absolute right-4 top-[calc(max(12px,env(safe-area-inset-top))+56px)] z-10 rounded-full bg-[#22C38E] px-4 py-2 text-[13px] font-bold">
          {tc.done(pages.length)}
        </button>
      )}

      <input
        ref={native}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = "";
          finish([...pages, ...f]);
        }}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple={multiple}
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = "";
          finish([...pages, ...f]);
        }}
      />
    </div>
  );
}
