/**
 * A4 qogʻoz: ikki ustun, tepa-pastda yozuv, orqada watermark. Sahifalarga oʻzimiz boʻlamiz (balandlik oʻlchanadi),
 * shunda ekrandagi koʻrinish bilan chop etilgani bir xil chiqadi.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MathText } from "@/design/Math";
import type { Paper, PaperQuestion } from "@/data/types";
import { OPTIONS } from "../tasks/taskStore";
import { letterKey, plain } from "./generate";
import { t } from "@/i18n";

const p = t.paper;
const MM = 96 / 25.4;
const W = 210 * MM;
const H = 297 * MM;
const BAR = 9 * MM; // tepa va past yozuv joyi
const PAD_X = 9 * MM;
const TOP = 17 * MM;
const BODY = H - 2 * TOP;
const GAP = 8 * MM;
const COL = (W - 2 * PAD_X - GAP) / 2;
const BLUE = "#3F6FC1";

export type Look = Pick<Paper, "header_left" | "header_right" | "watermark" | "with_key"> & { title: string; class_name: string };
interface Block { key: string; node: ReactNode }
interface Section { key: string; head?: ReactNode; blocks: Block[] }

function QuestionBlock({ n, q, onClick }: { n: number; q: PaperQuestion; onClick?: () => void }) {
  const long = Math.max(0, ...(q.options ?? []).map((o) => plain(o).length));
  const math = q.options?.some((o) => o.includes("$"));
  const cols = long <= (math ? 6 : 8) ? 4 : long <= 20 ? 2 : 1;
  return (
    <div onClick={onClick} className={onClick ? "cursor-pointer rounded hover:bg-[#3F6FC118]" : undefined} style={{ paddingBottom: 9 }}>
      <p style={{ textAlign: "justify" }}>{n}. <MathText text={q.text} /></p>
      {q.options ? (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, marginTop: 4, rowGap: 3 }}>
          {q.options.map((o, i) => <span key={i}>{OPTIONS[i]}) <MathText text={o} /></span>)}
        </div>
      ) : (
        <p style={{ marginTop: 12 }}>{p.answer}: ____________________</p>
      )}
    </div>
  );
}

function sections(look: Look, variants: PaperQuestion[][], show: number[], onPick?: (v: number, i: number) => void): Section[] {
  const many = variants.length > 1;
  const out: Section[] = show.map((v) => ({
    key: `v${v}`,
    head: (
      <div style={{ display: "flex", gap: 14, paddingBottom: 10 }}>
        <span style={{ flex: 1 }}>{p.student}: ______________________________________</span>
        <span>{p.cls}: {look.class_name || "_______"}</span>
        {many && <b>{p.variant(v + 1)}</b>}
      </div>
    ),
    blocks: [
      { key: "t", node: <p style={{ textAlign: "center", fontWeight: 700, paddingBottom: 9 }}>{look.title}</p> },
      ...variants[v].map((q, i) => ({ key: `q${i}`, node: <QuestionBlock n={i + 1} q={q} onClick={onPick && (() => onPick(v, i))} /> })),
      ...(variants[v].some((q) => q.options) ? [{ key: "how", node: <p style={{ fontStyle: "italic", fontSize: 13 }}>{p.answerHow}</p> }] : []),
    ],
  }));
  if (look.with_key)
    out.push({
      key: "key",
      head: <p style={{ textAlign: "center", fontWeight: 700, paddingBottom: 10 }}>{look.title}. {p.keyTitle}</p>,
      blocks: variants.flatMap((qs, v): Block[] => {
        const head = { key: `h${v}`, node: <p style={{ fontWeight: 700, padding: "4px 0" }}>{p.variant(v + 1)}</p> };
        if (!qs.some((q) => q.options)) return [head, ...qs.map((q, i) => ({ key: `k${v}-${i}`, node: <p style={{ paddingBottom: 4 }}>{i + 1}. <MathText text={q.answer} /></p> }))];
        return [head, {
          key: `k${v}`,
          node: <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", rowGap: 4, paddingBottom: 12 }}>{Object.entries(letterKey(qs)).map(([n, a]) => <span key={n}>{n}. <b>{a}</b></span>)}</div>,
        }];
      }),
    });
  return out;
}

const text = { fontFamily: '"Times New Roman", Tinos, Times, serif', fontSize: 15.5, lineHeight: 1.28, color: "#111" } as const;

interface PageData { section: Section; first: boolean; cols: [Block[], Block[]]; headH: number }

/** Bloklarni ustunlarga ketma-ket joylash */
function layout(secs: Section[], h: Map<string, number>): PageData[] {
  const pages: PageData[] = [];
  for (const section of secs) {
    const headH = h.get(`${section.key}/head`) ?? 0;
    let page: PageData = { section, first: true, cols: [[], []], headH };
    let col = 0;
    let y = 0;
    pages.push(page);
    for (const b of section.blocks) {
      const bh = h.get(`${section.key}/${b.key}`) ?? 0;
      if (y > 0 && y + bh > BODY - (page.first ? headH : 0)) {
        y = 0;
        if (++col > 1) {
          page = { section, first: false, cols: [[], []], headH: 0 };
          pages.push(page);
          col = 0;
        }
      }
      page.cols[col].push(b);
      y += bh;
    }
  }
  return pages;
}

function Bar({ look, bottom }: { look: Look; bottom?: boolean }) {
  if (!look.header_left && !look.header_right) return null;
  return (
    <div style={{ position: "absolute", left: PAD_X, right: PAD_X, [bottom ? "bottom" : "top"]: BAR - 14, borderBottom: `2px solid ${BLUE}`, color: BLUE, fontWeight: 700, display: "flex", justifyContent: "space-between", padding: "0 40px 2px" }}>
      <span>{look.header_left}</span><span>{look.header_right}</span>
    </div>
  );
}

function Sheet({ page, look }: { page: PageData; look: Look }) {
  const wm = look.watermark.trim();
  return (
    <div className="paper-page" style={{ ...text, position: "relative", width: W, height: H, background: "#fff", overflow: "hidden" }}>
      {wm && (
        <div aria-hidden style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
          <span style={{ transform: "rotate(-50deg)", whiteSpace: "nowrap", color: BLUE, opacity: 0.28, fontSize: Math.min(110, 1250 / wm.length) }}>{wm}</span>
        </div>
      )}
      <Bar look={look} />
      <div style={{ position: "absolute", left: PAD_X, right: PAD_X, top: TOP }}>
        {page.first && page.section.head}
        <div style={{ display: "flex", gap: GAP }}>
          {page.cols.map((bs, i) => <div key={i} style={{ width: COL }}>{bs.map((b) => <div key={b.key}>{b.node}</div>)}</div>)}
        </div>
      </div>
      <Bar look={look} bottom />
    </div>
  );
}

function usePages(secs: Section[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PageData[]>([]);
  const [fonts, setFonts] = useState(0);
  useLayoutEffect(() => {
    const h = new Map<string, number>();
    ref.current?.querySelectorAll<HTMLElement>("[data-b]").forEach((e) => h.set(e.dataset.b!, e.offsetHeight));
    setPages(layout(secs, h));
  }, [secs, fonts]);
  useLayoutEffect(() => {
    // formula shriftlari yuklangach balandlik oʻzgaradi
    const again = () => setFonts((x) => x + 1);
    document.fonts.addEventListener("loadingdone", again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, []);
  const ruler = (
    <div ref={ref} aria-hidden style={{ ...text, position: "absolute", visibility: "hidden", pointerEvents: "none", left: 0, top: 0, height: 0, width: 0, overflow: "hidden" }}>
      {secs.map((s) => (
        <div key={s.key}>
          <div data-b={`${s.key}/head`} style={{ width: W - 2 * PAD_X }}>{s.head}</div>
          {s.blocks.map((b) => <div key={b.key} data-b={`${s.key}/${b.key}`} style={{ width: COL }}>{b.node}</div>)}
        </div>
      ))}
    </div>
  );
  return { pages, ruler };
}

/** Ekrandagi koʻrinish: bitta variant, eniga moslab kichraytiriladi */
export function PaperPreview({ look, variants, v, onPick }: { look: Look; variants: PaperQuestion[][]; v: number; onPick: (v: number, i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const secs = useSections(look, variants, v, pickRef);
  const { pages, ruler } = usePages(secs);
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="relative space-y-4">
      {ruler}
      {pages.map((pg, i) => (
        <div key={i} className="mx-auto overflow-hidden rounded-[6px] border border-border shadow-soft" style={{ width: W * scale, height: H * scale }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0", width: W }}><Sheet page={pg} look={look} /></div>
        </div>
      ))}
    </div>
  );
}

function useSections(look: Look, variants: PaperQuestion[][], v: number | null, pick?: { current: (v: number, i: number) => void }) {
  const make = () => sections(look, variants, v == null ? variants.map((_, i) => i) : [v], pick && ((a, b) => pick.current(a, b)));
  const key = JSON.stringify([look, variants, v]);
  const [st, setSt] = useState(() => ({ key, secs: make() }));
  if (st.key !== key) setSt({ key, secs: make() });
  return st.secs;
}

/** Chop etish: sahifada faqat qogʻozlar qoladi. Oʻlchash tugagach oynani ochadi. */
export function PaperPrint({ look, variants, onDone }: { look: Look; variants: PaperQuestion[][]; onDone: () => void }) {
  const secs = useSections(look, variants, null);
  const { pages, ruler } = usePages(secs);
  const ready = pages.length > 0;
  const done = useRef(onDone);
  done.current = onDone;
  useLayoutEffect(() => {
    if (!ready) return;
    const old = document.title;
    let timer = 0;
    const end = () => done.current();
    window.addEventListener("afterprint", end);
    void document.fonts.ready.then(() => {
      timer = window.setTimeout(() => {
        document.title = look.title;
        window.print();
      }, 250);
    });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", end);
      document.title = old;
    };
  }, [ready, look.title]);
  return createPortal(
    <>
      {ruler}
      <div id="paper-print">
        <style>{`
          @page { size: A4; margin: 0; }
          #paper-print { display: none; }
          @media print {
            html, body { background: #fff !important; margin: 0 !important; height: auto !important; }
            body > *:not(#paper-print) { display: none !important; }
            #paper-print { display: block; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .paper-page { break-after: page; break-inside: avoid; height: ${H - 1}px !important; }
            .paper-page:last-child { break-after: auto; }
          }
        `}</style>
        {pages.map((pg, i) => <Sheet key={i} page={pg} look={look} />)}
      </div>
    </>,
    document.body,
  );
}
