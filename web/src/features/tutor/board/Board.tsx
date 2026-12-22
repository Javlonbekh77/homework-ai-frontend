/**
 * Doska — cheksiz katakli fazo. Kamera ssenariy aytgan sahnaga uchadi; oʻquvchi barmogʻi bilan
 * surib, ikki barmoq (yoki Ctrl + gʻildirak) bilan kattalashtirib, hamma joyini koʻra oladi.
 * "Kuzatish" bosilsa (yoki keyingi qadamda) kamera yana darsga qaytadi.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate, AnimatePresence, motion, useMotionValue } from "motion/react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import type { Scenario } from "../scenario";
import { buildState, CELL, u, type CameraState, type Item } from "./engine";
import { Geo, GeoContext, useGeo } from "./geo";
import { MotionCtx, type PrimitiveProps } from "./primitives/common";
import { PRIMITIVES, UNDERLAY } from "./primitives/registry";
import { Spark } from "./Spark";

/** fazo chegarasi (SVG birliklarida) */
const FAR = 200 * CELL;

export function Defs() {
  return (
    <defs>
      <pattern id="board-cell" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
        <path d={`M${CELL} 0 L0 0 0 ${CELL}`} fill="none" stroke="var(--board-grid)" strokeWidth={1} />
      </pattern>
      <pattern id="board-major" width={CELL * 4} height={CELL * 4} patternUnits="userSpaceOnUse">
        <rect width={CELL * 4} height={CELL * 4} fill="url(#board-cell)" />
        <path d={`M${CELL * 4} 0 L0 0 0 ${CELL * 4}`} fill="none" stroke="var(--board-grid-major)" strokeWidth={1.4} />
      </pattern>
      <filter id="board-chalk" x="-5%" y="-5%" width="110%" height="110%">
        <feGaussianBlur stdDeviation="0.35" />
      </filter>
      <filter id="sticker-shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity="0.35" />
      </filter>
    </defs>
  );
}

/** Spotlight: atrof xiralashadi, kerakli joy yorugʻ qoladi */
function Focus({ target, at, r }: { target?: string; at?: [number, number]; r?: number }) {
  const geo = useGeo();
  const rect = target ? geo.rect(target) : null;
  if (!rect && !at) return null;
  const cx = rect ? rect.x + rect.w / 2 : u(at![0]);
  const cy = rect ? rect.y + rect.h / 2 : u(at![1]);
  const rx = r ? u(r) : rect ? rect.w / 2 + CELL * 1.6 : CELL * 3;
  const ry = r ? u(r) : rect ? rect.h / 2 + CELL * 1.4 : CELL * 3;
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} pointerEvents="none">
      <defs>
        <filter id="focus-blur">
          <feGaussianBlur stdDeviation="28" />
        </filter>
        <mask id="focus-mask" maskUnits="userSpaceOnUse" x={-FAR} y={-FAR} width={FAR * 2} height={FAR * 2}>
          <rect x={-FAR} y={-FAR} width={FAR * 2} height={FAR * 2} fill="#fff" />
          <motion.ellipse cx={cx} cy={cy} fill="#000" filter="url(#focus-blur)" initial={{ rx: rx * 3, ry: ry * 3 }} animate={{ rx, ry }} transition={{ duration: 0.7, ease: "easeOut" }} />
        </mask>
      </defs>
      <rect x={-FAR} y={-FAR} width={FAR * 2} height={FAR * 2} fill="var(--board-shade)" mask="url(#focus-mask)" />
      <motion.ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="var(--board-glow)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7 }} />
    </motion.g>
  );
}

function Render({ item, live, state }: { item: Item; live: boolean; state: ReturnType<typeof buildState> }) {
  const C = PRIMITIVES[item.a.do] as React.ComponentType<PrimitiveProps<Item["a"]>>;
  if (!C) {
    console.warn(`[doska] nomaʼlum harakat: ${item.a.do}`);
    return null;
  }
  const gone = item.gone;
  return (
    <motion.g
      initial={false}
      animate={gone ? (gone.how === "clear" ? { opacity: 0, x: -u(4) } : { opacity: 0 }) : { opacity: 1, x: 0 }}
      transition={{ duration: gone?.how === "clear" ? 0.7 : 0.5, ease: "easeIn" }}
    >
      <C item={item} a={item.a} live={live} state={state} />
    </motion.g>
  );
}

/** Uchqun qayerga qaraydi: diqqat nishoni yoki shu qadamda oxirgi chizilgan narsa */
function MascotLayer({ state, over, step, epoch, reduce }: { state: ReturnType<typeof buildState>; over: Item[]; step: number; epoch: number; reduce: boolean }) {
  const geo = useGeo();
  const lookId = state.focus?.target ?? [...over].reverse().find((it) => it.step === step && "id" in it.a)?.key;
  const r = lookId ? geo.rect(lookId) : null;
  const m = state.mascot;
  return (
    <Spark
      key={`spark-${epoch}`}
      to={m.to}
      mood={m.mood}
      lookAt={m.look ? [u(m.look[0]), u(m.look[1])] : r ? [r.x + r.w / 2, r.y + r.h / 2] : undefined}
      reduce={reduce}
      instant={m.step < step}
    />
  );
}

export type Insets = { top: number; right: number; bottom: number; left: number };

/**
 * Kamera: dunyo nuqtasi (cx, cy) ekrandagi "boʻsh joy" markaziga tushadi, `s` — piksel/birlik.
 * viewBox = (cx − ax/s, cy − ay/s, W/s, H/s).
 */
function useCamera(svg: React.RefObject<SVGSVGElement | null>, box: { w: number; h: number }, insets: Insets) {
  const cx = useMotionValue(u(12));
  const cy = useMotionValue(u(8));
  const s = useMotionValue(1);
  const ax = insets.left + (box.w - insets.left - insets.right) / 2;
  const ay = insets.top + (box.h - insets.top - insets.bottom) / 2;
  const anchor = useRef({ ax, ay, w: box.w, h: box.h });
  anchor.current = { ax, ay, w: box.w, h: box.h };

  const paint = useCallback(() => {
    const el = svg.current;
    const { ax, ay, w, h } = anchor.current;
    if (!el || !w || !h) return;
    const k = s.get();
    el.setAttribute("viewBox", `${cx.get() - ax / k} ${cy.get() - ay / k} ${w / k} ${h / k}`);
  }, [svg, cx, cy, s]);

  useEffect(() => {
    const offs = [cx.on("change", paint), cy.on("change", paint), s.on("change", paint)];
    return () => offs.forEach((o) => o());
  }, [cx, cy, s, paint]);
  useLayoutEffect(paint, [paint, box.w, box.h, ax, ay]);

  /** kamera maydonini ekranning boʻsh joyiga sigʻdirish uchun s */
  const fit = useCallback(
    (cam: CameraState) => {
      const aw = Math.max(120, box.w - insets.left - insets.right);
      const ah = Math.max(120, box.h - insets.top - insets.bottom);
      return Math.min(aw / u(cam.w), ah / u(cam.h));
    },
    [box.w, box.h, insets],
  );
  return { cx, cy, s, fit };
}

export function Board({
  scenario,
  step,
  revealed,
  epoch,
  reduce,
  insets = { top: 0, right: 0, bottom: 0, left: 0 },
  className,
}: {
  scenario: Scenario;
  step: number;
  revealed: number;
  epoch: number;
  reduce: boolean;
  insets?: Insets;
  className?: string;
}) {
  const [geo] = useState(() => new Geo());
  const state = useMemo(() => buildState(scenario, step, revealed), [scenario, step, revealed]);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [free, setFree] = useState(false);
  const cam = useCamera(svg, box, insets);
  const first = useRef(true);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // keyingi qadam — kamera yana darsni kuzatadi
  useEffect(() => {
    setFree(false);
  }, [step, epoch]);

  // kamera: ssenariy aytgan joyga uchadi
  const c = state.camera;
  useEffect(() => {
    if (free || !box.w) return;
    const target = { x: u(c.at[0]), y: u(c.at[1]), s: cam.fit(c) };
    if (first.current || reduce) {
      first.current = false;
      cam.cx.set(target.x);
      cam.cy.set(target.y);
      cam.s.set(target.s);
      return;
    }
    const opts = { duration: 1.2, ease: [0.65, 0, 0.35, 1] as const };
    const a = [animate(cam.cx, target.x, opts), animate(cam.cy, target.y, opts), animate(cam.s, target.s, opts)];
    return () => a.forEach((x) => x.stop());
  }, [c, free, box.w, box.h, cam, reduce]);

  /* ---------- surish va kattalashtirish ---------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number } | null>(null);

  const zoomAt = (k: number, px: number, py: number) => {
    // ekrandagi (px, py) nuqta joyida qoladi
    const s0 = cam.s.get();
    const s1 = Math.min(6, Math.max(0.08, s0 * k));
    const { ax, ay } = { ax: insets.left + (box.w - insets.left - insets.right) / 2, ay: insets.top + (box.h - insets.top - insets.bottom) / 2 };
    const wx = cam.cx.get() + (px - ax) / s0;
    const wy = cam.cy.get() + (py - ay) / s0;
    cam.s.set(s1);
    cam.cx.set(wx - (px - ax) / s1);
    cam.cy.set(wy - (py - ay) / s1);
  };

  const local = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: React.PointerEvent) => {
    wrap.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: cam.s.get() };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) {
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      if (!free && Math.hypot(dx, dy) < 2) return;
      setFree(true);
      cam.cx.stop();
      cam.cy.stop();
      cam.cx.set(cam.cx.get() - dx / cam.s.get());
      cam.cy.set(cam.cy.get() - dy / cam.s.get());
    } else if (pointers.current.size === 2 && pinch.current) {
      setFree(true);
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const target = (pinch.current.s * d) / (pinch.current.d || 1);
      zoomAt(target / cam.s.get(), (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setFree(true);
      const p = local(e);
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y);
      else {
        cam.cx.set(cam.cx.get() + e.deltaX / cam.s.get());
        cam.cy.set(cam.cy.get() + e.deltaY / cam.s.get());
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  // oʻchirilganlar: faqat shu qadamda oʻchgan boʻlsa (yoʻqolish animatsiyasi uchun) koʻrinadi
  const visible = state.items.filter((it) => !it.gone || it.gone.step === step);
  const alive = (it: Item) => {
    const t = "target" in it.a ? state.byId.get(it.a.target) : undefined;
    return !t?.gone || t.gone.step === step;
  };
  const under = visible.filter((it) => UNDERLAY.has(it.a.do) && alive(it));
  const over = visible.filter((it) => !UNDERLAY.has(it.a.do) && alive(it));
  const live = (it: Item) => it.step === step || it.upd === step;

  return (
    <GeoContext.Provider value={geo}>
      <MotionCtx.Provider value={{ reduce }}>
        <div
          ref={wrap}
          className={className ?? "absolute inset-0"}
          style={{ touchAction: "none", cursor: "grab" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <svg ref={svg} className="board-svg block h-full w-full select-none" role="img" aria-label={scenario.title} preserveAspectRatio="xMidYMid meet">
            <Defs />
            <rect x={-FAR} y={-FAR} width={FAR * 2} height={FAR * 2} fill="var(--board-bg)" />
            <rect x={-FAR} y={-FAR} width={FAR * 2} height={FAR * 2} fill="url(#board-major)" />
            <g key={epoch}>
              {under.map((it) => (
                <Render key={it.key} item={it} live={live(it)} state={state} />
              ))}
              {over.map((it) => (
                <Fragment key={it.key}>
                  <Render item={it} live={live(it)} state={state} />
                </Fragment>
              ))}
            </g>
            <AnimatePresence>{state.focus && !free && <Focus key={`${step}-${state.focus.target ?? state.focus.at?.join()}`} {...state.focus} />}</AnimatePresence>
            <MascotLayer state={state} over={over} step={step} epoch={epoch} reduce={reduce} />
          </svg>
          <div className="tutor-vignette" aria-hidden />
        </div>
        <div className="tutor-camera-tools" style={{ bottom: insets.bottom + 12, right: insets.right + 12 }}>
          <AnimatePresence>
            {free && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                onClick={() => setFree(false)}
                className="tutor-follow"
              >
                <LocateFixed className="size-4" /> Darsga qaytish
              </motion.button>
            )}
          </AnimatePresence>
          <div className="tutor-zoom">
            <button type="button" aria-label="Kattalashtirish" onClick={() => (setFree(true), zoomAt(1.3, box.w / 2, box.h / 2))}>
              <Plus className="size-4" />
            </button>
            <button type="button" aria-label="Kichiklashtirish" onClick={() => (setFree(true), zoomAt(1 / 1.3, box.w / 2, box.h / 2))}>
              <Minus className="size-4" />
            </button>
          </div>
        </div>
      </MotionCtx.Provider>
    </GeoContext.Provider>
  );
}
