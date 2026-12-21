/**
 * Doirachali test blankini telefon kamerasi bilan jonli tekshirish.
 *
 * Kadrlar ~5/s backend'ga yuboriladi (/api/omr/sheet/read-frame). Ramka rangi:
 *   qizil/toʻq sariq — maslahat bor (qiya, qorongʻi, uzoq, xira, QR yoʻq) — rasm olinmaydi;
 *   sariq — hammasi yaxshi, natija barqarorlashyapti;
 *   yashil — 5 kadrdan 4 tasi bir xil oʻqildi: rasm avtomatik olinadi va natija koʻrsatiladi.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Check, ChevronLeft, Flashlight, RotateCcw, ScanLine } from "lucide-react";
import { api } from "@/data/api";
import { useOmrTests } from "@/data/hooks";
import type { OmrTest, Student } from "@/data/types";
import { omrApiBase, readSheetFrame, SheetScanError, type FrameResult, type SheetMeta, type SheetRead } from "@/data/api/omrSheet";
import { Button } from "@/design/ui/Button";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";
import { ReportPanel } from "./ReportPanel";
import { frameHint, gradeLocked, mainSheet, sheetKey, Stabilizer, type Grade, type Hint, type Locked } from "./stability";

const u = t.scan;
const MAX_SIDE = 1280;
const MIN_INTERVAL = 170; // ms: soniyasiga ~5-6 kadr (backend chegarasi 6)

type CamState = "starting" | "on" | "denied" | "insecure" | "missing";

export type ScanRecord = {
  key: string;
  test_id: string;
  student_id: string | null;
  student_number: number | null;
  name: string | null;
  variant: number;
  answers: Locked["answers"];
  correct: number | null;
  total: number;
  at: string;
};

const storeKey = (testId: string) => `smartcheck.scan.${testId}`;
function loadSession(testId: string | undefined): Record<string, ScanRecord> {
  if (!testId) return {};
  try {
    return JSON.parse(localStorage.getItem(storeKey(testId)) ?? "{}") as Record<string, ScanRecord>;
  } catch {
    return {};
  }
}

const RING = { correct: "#16a34a", wrong: "#dc2626", review: "#eab308", empty: "#94a3b8" } as const;

export default function SheetScanPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: tests } = useOmrTests();

  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const stab = useRef(new Stabilizer());
  const metaHint = useRef<SheetMeta | null>(null);
  const suppress = useRef<{ key: string; misses: number } | null>(null);
  const pausedRef = useRef(false);

  const [cam, setCam] = useState<CamState>("starting");
  const [frame, setFrame] = useState<FrameResult | null>(null);
  const [hint, setHint] = useState<Hint | "done">("no_sheet");
  const [progress, setProgress] = useState(0);
  const [offline, setOffline] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null); // null — qurilmada chiroq yoʻq
  const [size, setSize] = useState({ vw: 16, vh: 9, cw: 1, ch: 1 });
  const [locked, setLocked] = useState<{ l: Locked; photo: string; replaceOf: ScanRecord | null } | null>(null);
  const [activeTest, setActiveTest] = useState<string | undefined>(id);
  const [session, setSession] = useState<Record<string, ScanRecord>>(() => loadSession(id));
  const [report, setReport] = useState(false);

  const test: OmrTest | null = useMemo(() => tests?.find((x) => x.id === activeTest) ?? null, [tests, activeTest]);
  const { data: students = [] } = useQuery({
    queryKey: ["classStudents", test?.class_id],
    queryFn: () => api.getClassStudents(test!.class_id),
    enabled: !!test?.class_id,
  });

  useEffect(() => setSession(loadSession(activeTest)), [activeTest]);

  // ---------------------------------------------------------------- kamera
  const stop = () => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!window.isSecureContext) return setCam("insecure");
      if (!navigator.mediaDevices?.getUserMedia) return setCam("missing");
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) return s.getTracks().forEach((tr) => tr.stop());
        stream.current = s;
        const track = s.getVideoTracks()[0];
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorch(caps.torch ? false : null);
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => {}); // ba'zi brauzerlarda va'da kech qaytadi — kutmaymiz
        }
        setCam("on");
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        setCam(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "missing");
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  // ekran va video oʻlchami (ramkani video ustiga toʻgʻri chizish uchun)
  useEffect(() => {
    const measure = () => {
      const v = video.current;
      const el = box.current;
      if (!v || !el) return;
      setSize({ vw: v.videoWidth || 16, vh: v.videoHeight || 9, cw: el.clientWidth, ch: el.clientHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    const v = video.current;
    v?.addEventListener("loadedmetadata", measure);
    return () => {
      ro.disconnect();
      v?.removeEventListener("loadedmetadata", measure);
    };
  }, [cam]);

  // ---------------------------------------------------------------- kadr olish
  const grab = useCallback(async (): Promise<Blob | null> => {
    const v = video.current;
    if (!v || !v.videoWidth) return null;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const c = (canvas.current ??= document.createElement("canvas"));
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", 0.8));
  }, []);

  const onLock = useCallback(
    (l: Locked, blob: Blob) => {
      if (suppress.current?.key === l.key) return false;
      if (!activeTest || activeTest !== l.meta.t) setActiveTest(l.meta.t);
      const prev = loadSession(l.meta.t)[l.key] ?? null;
      setLocked({ l, photo: URL.createObjectURL(blob), replaceOf: prev });
      pausedRef.current = true;
      navigator.vibrate?.(80);
      return true;
    },
    [activeTest],
  );

  // asosiy sikl: kadr -> backend -> maslahat/ovoz -> (yashil boʻlsa) natija
  useEffect(() => {
    if (cam !== "on") return;
    let alive = true;
    const ctrl = new AbortController();
    (async () => {
      while (alive) {
        const started = performance.now();
        if (pausedRef.current || document.hidden) {
          await new Promise((r) => setTimeout(r, 200));
          continue;
        }
        const blob = await grab();
        if (!blob) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }
        try {
          const sent = performance.now();
          const r = await readSheetFrame(blob, metaHint.current, ctrl.signal);
          if (!alive || pausedRef.current) continue;
          stab.current.observe(performance.now() - sent);
          setOffline(false);
          const sh = mainSheet(r);
          if (sh?.qr && sh.meta) metaHint.current = sh.meta;
          const h = frameHint(r, sh);
          // "Keyingi" bosilgandan keyin oʻsha blank kadrdan chiqmaguncha qayta olinmaydi
          if (suppress.current) {
            const k = sh?.meta ? sheetKey(sh.meta, sh.student_number) : null;
            if (k === suppress.current.key) suppress.current.misses = 0;
            else if (++suppress.current.misses >= 3) suppress.current = null;
          }
          const l = stab.current.push(sh, h);
          const done = !!suppress.current && !!sh?.meta && sheetKey(sh.meta, sh.student_number) === suppress.current.key;
          setFrame(r);
          setHint(done ? "done" : h);
          setProgress(stab.current.progress);
          if (l && onLock(l, blob)) stab.current.reset();
        } catch (e) {
          if (!alive) break;
          if (e instanceof SheetScanError && e.status === 429) await new Promise((r) => setTimeout(r, 400));
          else if (!(e instanceof DOMException)) {
            setOffline(true);
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
        const wait = MIN_INTERVAL - (performance.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [cam, grab, onLock]);

  // ---------------------------------------------------------------- natija
  const nameFor = useCallback(
    (l: Locked): string | null => {
      if (l.meta.s) return students.find((s: Student) => s.id === l.meta.s)?.full_name ?? null;
      if (l.studentNumber && students.length >= l.studentNumber) return students[l.studentNumber - 1]?.full_name ?? null;
      return null;
    },
    [students],
  );

  const grade: Grade | null = locked && test && test.id === locked.l.meta.t ? gradeLocked(locked.l, test.keys) : null;

  const save = (l: Locked, g: Grade | null) => {
    const rec: ScanRecord = {
      key: l.key,
      test_id: l.meta.t,
      student_id: l.meta.s,
      student_number: l.studentNumber,
      name: nameFor(l),
      variant: l.meta.var,
      answers: l.answers,
      correct: g?.correct ?? null,
      total: l.meta.q,
      at: new Date().toISOString(),
    };
    const next = { ...loadSession(l.meta.t), [l.key]: rec };
    localStorage.setItem(storeKey(l.meta.t), JSON.stringify(next));
    setSession(next);
  };

  const resume = (keepSuppressed: boolean) => {
    if (locked) {
      URL.revokeObjectURL(locked.photo);
      if (keepSuppressed) suppress.current = { key: locked.l.key, misses: 0 };
    }
    setLocked(null);
    stab.current.reset();
    setProgress(0);
    pausedRef.current = false;
  };

  // yangi blank (takror emas) qulflanganda darhol saqlanadi
  useEffect(() => {
    if (locked && !locked.replaceOf) save(locked.l, grade);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked?.l.key, locked?.photo, test?.id]);

  // ---------------------------------------------------------------- chizish
  const cover = Math.max(size.cw / size.vw, size.ch / size.vh);
  const offX = (size.cw - size.vw * cover) / 2;
  const offY = (size.ch - size.vh * cover) / 2;
  const P = (p: [number, number]) => [p[0] * size.vw * cover + offX, p[1] * size.vh * cover + offY] as const;
  const radiusPx = (s: SheetRead) => (s.radius ?? 0.006) * Math.max(size.vw, size.vh) * cover;

  const shownSheet: SheetRead | null = locked ? locked.l.sheet : frame ? mainSheet(frame) : null;
  const lockedColor = "#22c55e";
  const outline = locked || hint === "done" ? lockedColor : hint === "ok" || hint === "hold" ? "#facc15" : "#f97316";
  const count = Object.keys(session).length;
  const classSize = students.length;
  const reviewCount = grade?.perQ.filter((x) => x === "review").length ?? 0;

  const ringColor = (q: number, status: string): string => {
    if (grade) return RING[grade.perQ[q - 1]];
    return status === "single" ? RING.correct : status === "blank" ? RING.empty : RING.review;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* yuqori panel */}
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <button aria-label={u.back} onClick={() => nav(-1)} className="grid size-10 place-items-center rounded-full bg-white/10">
          <ChevronLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{test ? test.title : u.title}</div>
          <div className="text-xs text-white/70">{classSize ? u.checkedOf(count, classSize) : u.checked(count)}</div>
        </div>
        {torch !== null && (
          <button aria-label={u.torch} onClick={toggleTorch} className={cn("grid size-10 place-items-center rounded-full", torch ? "bg-yellow-400 text-black" : "bg-white/10")}>
            <Flashlight className="size-5" />
          </button>
        )}
      </div>

      {/* kamera */}
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} playsInline muted autoPlay className={cn("absolute inset-0 size-full object-cover", locked && "invisible")} />
        {locked && <img src={locked.photo} alt="" className="absolute inset-0 size-full object-cover" />}

        {cam !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">
            {cam === "starting" ? u.cam.starting : u.cam[cam]}
          </div>
        )}

        <svg className="pointer-events-none absolute inset-0 size-full" width={size.cw} height={size.ch}>
          {shownSheet && (
            <polygon
              points={shownSheet.corners.map((c) => P(c).join(",")).join(" ")}
              fill={locked ? "rgba(34,197,94,0.08)" : "none"}
              stroke={outline}
              strokeWidth={locked ? 5 : 4}
              strokeLinejoin="round"
            />
          )}
          {shownSheet?.status === "ok" &&
            shownSheet.answers.map((a) => {
              const st = locked ? locked.l.answers[a.q - 1]?.status ?? a.status : a.status;
              if (st === "blank" && !locked) return null;
              const [x, y] = P(a.center);
              return <circle key={a.q} cx={x} cy={y} r={Math.max(5, radiusPx(shownSheet) * 1.25)} fill="none" stroke={ringColor(a.q, st)} strokeWidth={3} />;
            })}
        </svg>

        {/* maslahat chipi */}
        {cam === "on" && !locked && (
          <div className="absolute inset-x-0 top-3 flex justify-center px-4">
            <div
              className={cn(
                "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-lg",
                offline ? "bg-red-600" : hint === "done" ? "bg-green-600" : hint === "ok" || hint === "hold" ? "bg-yellow-400 text-black" : "bg-orange-500",
              )}
            >
              {hint === "done" ? <Check className="size-4" /> : hint === "ok" || hint === "hold" ? <Dots n={progress} of={stab.current.need} /> : <ScanLine className="size-4" />}
              {offline ? (
                <span className="flex flex-col leading-tight">
                  {u.server}
                  <span className="text-[11px] font-normal opacity-80">{omrApiBase().replace(/^https?:\/\//, "")}</span>
                </span>
              ) : (
                u.hints[hint]
              )}
            </div>
          </div>
        )}
      </div>

      {/* natija kartasi */}
      {locked ? (
        <ResultCard
          locked={locked.l}
          grade={grade}
          name={nameFor(locked.l)}
          unknownTest={!test || test.id !== locked.l.meta.t}
          reviewCount={reviewCount}
          replaceOf={locked.replaceOf}
          onReplace={() => {
            save(locked.l, grade);
            resume(true);
          }}
          onKeep={() => resume(true)}
          onNext={() => resume(true)}
          onRescan={() => resume(false)}
        />
      ) : report ? (
        <ReportPanel
          records={Object.values(session)}
          test={test}
          classSize={classSize}
          onClose={() => {
            setReport(false);
            pausedRef.current = false;
          }}
        />
      ) : (
        <div className="flex items-center justify-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-3 text-xs text-white/60">
          <span>{count ? u.checked(count) : u.empty}</span>
          {count > 0 && (
            <button
              onClick={() => {
                setReport(true);
                pausedRef.current = true; // xulosa ochiq turganda kadr yuborilmaydi
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-sm font-semibold text-white"
            >
              <BarChart3 className="size-4" />
              {u.results}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Dots({ n, of }: { n: number; of: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={cn("size-1.5 rounded-full", i < n ? "bg-black" : "bg-black/25")} />
      ))}
    </span>
  );
}

function ResultCard(props: {
  locked: Locked;
  grade: Grade | null;
  name: string | null;
  unknownTest: boolean;
  reviewCount: number;
  replaceOf: ScanRecord | null;
  onReplace: () => void;
  onKeep: () => void;
  onNext: () => void;
  onRescan: () => void;
}) {
  const { locked: l, grade, name } = props;
  const who = name ?? (l.meta.s ? l.meta.s : u.journal(l.studentNumber));
  const pct = grade ? Math.round((100 * grade.correct) / grade.total) : null;
  return (
    <div className="max-h-[55%] overflow-y-auto rounded-t-3xl bg-white px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 text-slate-900 dark:bg-slate-900 dark:text-white">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-green-500 text-white">
          <Check className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-bold">{who}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {u.variant(l.meta.var)}
            {l.meta.id === 1 && name ? ` · ${u.journal(l.studentNumber)}` : ""}
          </div>
        </div>
        {grade && (
          <div className="text-right">
            <div className="text-2xl font-extrabold tabular-nums">{u.score(grade.correct, grade.total)}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{pct}%</div>
          </div>
        )}
      </div>

      {props.unknownTest && <p className="mt-2 text-xs text-amber-600">{u.unknownTest}</p>}
      {props.reviewCount > 0 && <p className="mt-2 text-xs font-semibold text-amber-600">{u.review(props.reviewCount)}</p>}

      <div className="mt-3 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {l.answers.map((a) => {
          const k = grade?.perQ[a.q - 1] ?? (a.status === "single" ? "correct" : a.status === "blank" ? "empty" : "review");
          return (
            <div
              key={a.q}
              className="rounded-lg border px-1 py-1 text-center text-xs tabular-nums"
              style={{ borderColor: RING[k], background: `${RING[k]}1a` }}
            >
              <span className="text-slate-500 dark:text-slate-400">{a.q}.</span>{" "}
              <b>{a.status === "single" ? a.choice : a.status === "blank" ? "–" : a.status === "multiple" ? "2+" : "?"}</b>
            </div>
          );
        })}
      </div>

      {grade && (
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          {(["correct", "wrong", "review", "empty"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span className="size-2.5 rounded-full" style={{ background: RING[k] }} />
              {u.legend[k]}
            </span>
          ))}
        </div>
      )}

      {props.replaceOf ? (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold">
            {u.replaceAsk(props.replaceOf.correct !== null ? `${props.replaceOf.correct}/${props.replaceOf.total}` : u.locked)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={props.onKeep}>{u.keep}</Button>
            <Button variant="fire" onClick={props.onReplace}>{u.replace}</Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
          <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={props.onRescan}>{u.rescan}</Button>
          <Button variant="fire" onClick={props.onNext}>{u.next}</Button>
        </div>
      )}
    </div>
  );
}
