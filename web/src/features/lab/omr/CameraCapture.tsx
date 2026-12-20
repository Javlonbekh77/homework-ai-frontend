import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCcw, SwitchCamera } from "lucide-react";
import { Button } from "@/design/ui/Button";
import { t } from "@/i18n";

const u = t.lab;
const MAX_SIDE = 2000;
/** Yoʻnaltiruvchi ramka: daftar sahifasi nisbati (A5 ≈ 148×210) va koʻrinish maydonidagi kengligi */
const PAGE_RATIO = 148 / 210;
const FRAME_W = 0.84;

type CamState = "idle" | "starting" | "on" | "denied" | "insecure" | "missing";

/** Rasm manbaidan (kerak boʻlsa kesib) JPEG Blob: uzun tomoni 2000 px gacha */
async function toJpeg(src: CanvasImageSource, sw: number, sh: number, crop?: { x: number; y: number; w: number; h: number }) {
  const c = crop ?? { x: 0, y: 0, w: sw, h: sh };
  const scale = Math.min(1, MAX_SIDE / Math.max(c.w, c.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(c.w * scale);
  canvas.height = Math.round(c.h * scale);
  canvas.getContext("2d")!.drawImage(src, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.9));
}

export async function fileToJpeg(file: File): Promise<Blob> {
  // EXIF burilishi hisobga olinadi — ekrandagi rasm va serverdagi koordinatalar mos keladi
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await toJpeg(bmp, bmp.width, bmp.height);
  } finally {
    bmp.close();
  }
}

export function CameraCapture({ onImage, busy }: { onImage: (blob: Blob) => void; busy: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<CamState>("idle");
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  const stop = () => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  };

  const start = useCallback(async (mode: "environment" | "user") => {
    stop();
    if (!window.isSecureContext) return setState("insecure");
    if (!navigator.mediaDevices?.getUserMedia) return setState("missing");
    setState("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: mode }, width: { ideal: 2560 }, height: { ideal: 1920 } },
      });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      setState("on");
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "missing");
    }
  }, []);

  useEffect(() => {
    void start(facing);
    return stop;
  }, [facing, start]);

  // Ramka ichidagi qismni videoning haqiqiy pikselida kesib olish (object-cover hisobga olinadi)
  const shoot = async () => {
    const v = video.current;
    const el = box.current;
    if (!v || !el || !v.videoWidth) return;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    const bw = el.clientWidth;
    const bh = el.clientHeight;
    const cover = Math.max(bw / vw, bh / vh);
    const offX = (vw * cover - bw) / 2;
    const offY = (vh * cover - bh) / 2;
    const fw = bw * FRAME_W;
    const fh = Math.min(fw / PAGE_RATIO, bh * 0.92);
    const fx = (bw - fw) / 2;
    const fy = (bh - fh) / 2;
    // ramkadan biroz kengroq olamiz (8%) — sahifa chetlari kesilib qolmasin
    const pad = 0.04;
    const crop = {
      x: Math.max(0, (fx - fw * pad + offX) / cover),
      y: Math.max(0, (fy - fh * pad + offY) / cover),
      w: Math.min(vw, (fw * (1 + 2 * pad)) / cover),
      h: Math.min(vh, (fh * (1 + 2 * pad)) / cover),
    };
    crop.w = Math.min(crop.w, vw - crop.x);
    crop.h = Math.min(crop.h, vh - crop.y);
    onImage(await toJpeg(v, vw, vh, crop));
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    onImage(await fileToJpeg(f));
  };

  const message =
    state === "denied" ? u.cameraDenied : state === "insecure" ? u.cameraInsecure : state === "missing" ? u.cameraMissing : null;

  return (
    <div className="space-y-4">
      <div ref={box} className="relative mx-auto aspect-[3/4] w-full max-w-md overflow-hidden rounded-[22px] bg-[#120d0a]">
        <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" aria-label={u.camera} />
        {/* Yoʻnaltiruvchi ramka: tashqarisi xiralashtirilgan, burchaklari olov rangida */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div
            className="relative rounded-[14px] shadow-[0_0_0_9999px_rgba(10,6,4,0.55)]"
            style={{ width: `${FRAME_W * 100}%`, aspectRatio: `${PAGE_RATIO}`, maxHeight: "92%" }}
          >
            {(["left-0 top-0 border-l-4 border-t-4 rounded-tl-[14px]", "right-0 top-0 border-r-4 border-t-4 rounded-tr-[14px]", "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-[14px]", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-[14px]"] as const).map((c) => (
              <span key={c} className={`absolute size-9 border-primary ${c}`} />
            ))}
            <div className="absolute inset-x-0 top-1/2 mx-auto h-px w-1/3 bg-white/30" />
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-3 text-center">
          <span className="rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white">{u.guide}</span>
        </div>
        {state !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {state === "starting" || state === "idle" ? (
              <p className="text-sm text-white/80">{u.cameraStarting}</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-white/90">{message}</p>
                {state === "denied" && (
                  <Button size="sm" variant="secondary" icon={<RefreshCcw className="size-4" />} onClick={() => void start(facing)}>
                    {u.tryAgain}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        {state === "on" && (
          <button
            type="button"
            onClick={() => setFacing(facing === "environment" ? "user" : "environment")}
            aria-label={u.switchCamera}
            className="absolute bottom-3 right-3 grid size-11 place-items-center rounded-full bg-black/55 text-white"
          >
            <SwitchCamera className="size-5" />
          </button>
        )}
      </div>
      <p className="text-center text-xs text-muted">{u.guideHint}</p>
      <div className="mx-auto flex max-w-md flex-col gap-2.5 sm:flex-row">
        <Button variant="fire" size="lg" block icon={<Camera className="size-5" />} disabled={state !== "on"} loading={busy} onClick={() => void shoot()}>
          {u.shoot}
        </Button>
        <Button variant="secondary" size="lg" block icon={<ImagePlus className="size-5" />} disabled={busy} onClick={() => fileInput.current?.click()}>
          {u.gallery}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
