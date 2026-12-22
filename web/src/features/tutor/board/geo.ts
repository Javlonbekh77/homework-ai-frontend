/**
 * Doskadagi yozuvlarning haqiqiy oʻlchamlari (doska birliklarida).
 * Formula va matnlar foreignObject ichida chiziladi; ularning chegarasi va ichidagi `part` (masalan "+ 5")
 * qayerdaligi shu yerda hisoblanadi — highlight, box, underline, Uchqunning ishorasi shunga tayanadi.
 */
import { createContext, useContext, useSyncExternalStore } from "react";

export type Rect = { x: number; y: number; w: number; h: number };

type Entry = { el: HTMLElement; ox: number; oy: number };

const norm = (s: string) =>
  s
    .replace(/\s+/g, "")
    .replace(/[-–]/g, "−")
    .replace(/\*/g, "⋅")
    .replace(/·/g, "⋅")
    .replace(/:/g, ":")
    .toLowerCase();

export class Geo {
  private els = new Map<string, Entry>();
  private subs = new Set<() => void>();
  private ver = 0;

  register(id: string, el: HTMLElement, ox: number, oy: number) {
    this.els.set(id, { el, ox, oy });
    this.bump();
    return () => {
      if (this.els.get(id)?.el === el) {
        this.els.delete(id);
        this.bump();
      }
    };
  }

  bump = () => {
    this.ver++;
    this.subs.forEach((f) => f());
  };

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };

  version = () => this.ver;

  rect(id: string): Rect | null {
    const e = this.els.get(id);
    if (!e) return null;
    return { x: e.ox + e.el.offsetLeft, y: e.oy + e.el.offsetTop, w: e.el.offsetWidth, h: e.el.offsetHeight };
  }

  /** `part` matni yozuv ichida qayerda; topilmasa — butun yozuv */
  partRect(id: string, part?: string): Rect | null {
    const whole = this.rect(id);
    const e = this.els.get(id);
    if (!whole || !e || !part) return whole;
    const want = norm(part);
    if (!want) return whole;
    // matn tugunlari va har belgining joyi
    const walker = document.createTreeWalker(e.el, NodeFilter.SHOW_TEXT);
    const map: { node: Text; off: number }[] = [];
    let flat = "";
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      // KaTeX'ning yashirin MathML qismini tashlab ketamiz
      if (n.parentElement?.closest(".katex-mathml")) continue;
      const txt = n.data;
      for (let i = 0; i < txt.length; i++) {
        const c = norm(txt[i]);
        if (!c) continue;
        flat += c;
        map.push({ node: n, off: i });
      }
    }
    const at = flat.indexOf(want);
    if (at < 0) return whole;
    const a = map[at];
    const b = map[at + want.length - 1];
    const range = document.createRange();
    range.setStart(a.node, a.off);
    range.setEnd(b.node, b.off + 1);
    const r = range.getBoundingClientRect();
    const box = e.el.getBoundingClientRect();
    if (!box.width || !r.width) return whole;
    const k = e.el.offsetWidth / box.width; // ekran px → doska birligi
    return { x: whole.x + (r.left - box.left) * k, y: whole.y + (r.top - box.top) * k, w: r.width * k, h: r.height * k };
  }
}

export const GeoContext = createContext<Geo>(new Geo());

/** Oʻlchamlar oʻzgarganda qayta chiziladi */
export function useGeo() {
  const geo = useContext(GeoContext);
  useSyncExternalStore(geo.subscribe, geo.version, geo.version);
  return geo;
}
