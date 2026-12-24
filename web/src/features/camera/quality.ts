/**
 * Kadr sifati: rasmga olishdan oldin kamera oqimidan (yoki tayyor rasmdan) tez tahlil.
 * Hammasi brauzerning oʻzida, 320 px gacha kichraytirilgan kulrang kadrda — rasm hech qayerga yuborilmaydi.
 *
 *  - yorugʻlik: markaziy qismning oʻrtacha yorqinligi (qorongʻi / juda yorugʻ)
 *  - yaltirash: juda oq (kuygan) piksellar ulushi — lampa yoki quyosh aksi
 *  - tiniqlik: Laplasian dispersiyasi (kamera qimirlagan yoki fokus yoʻq)
 *  - yozuv oʻlchami: qatorlar orasidagi masofa (gorizontal chiziqlar avtokorrelyatsiyasi) → uzoq / yaqin
 *  - sahifa bormi: chegaralar zichligi (kadr boʻsh boʻlsa)
 */

export type IssueCode = "dark" | "bright" | "glare" | "blur" | "far" | "close" | "tilt" | "noPage";

export type Metrics = {
  /** 0..255 */
  light: number;
  /** juda oq piksellar ulushi 0..1 */
  glare: number;
  /** tiniqlik (kattaroq — tiniqroq) */
  sharp: number;
  /** qator balandligi / kadr balandligi (0 — topilmadi) */
  line: number;
  /** chegara zichligi 0..1 */
  edges: number;
  /** yozuv kadr enining qancha qismini egallaydi 0..1 */
  spread: number;
  /** yorqinlik farqi (std) — boʻsh stol/devor boʻlsa juda kichik */
  contrast: number;
};

export const LIMITS = {
  dark: 70,
  bright: 238,
  glare: 0.05,
  blur: 120,
  far: 0.023,
  // ramka ichiga nisbatan: qisqa misollar sahifa enining uchdan birini egallashi odatiy hol
  spread: 0.3,
  close: 0.13,
  contrast: 9,
  tilt: 18,
};

const W = 320;

/** manbaning `at` dan boshlangan sw×sh qismi (video/rasm) → kulrang massiv, eni 320 px */
export function grab(src: CanvasImageSource, sw: number, sh: number, canvas?: HTMLCanvasElement, at = { x: 0, y: 0 }) {
  const w = Math.min(W, sw);
  const h = Math.max(1, Math.round((sh / sw) * w));
  const c = canvas ?? document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, at.x, at.y, sw, sh, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return { g, w, h };
}

export function measure(g: Float32Array, w: number, h: number): Metrics {
  // markaziy 80% (chetlar — stol, qoʻl, soya)
  const x0 = Math.round(w * 0.1);
  const x1 = Math.round(w * 0.9);
  const y0 = Math.round(h * 0.1);
  const y1 = Math.round(h * 0.9);

  let sum = 0;
  let sum2 = 0;
  let hot = 0;
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const v = g[y * w + x];
      sum += v;
      sum2 += v * v;
      if (v > 250) hot++;
      n++;
    }
  const light = sum / n;
  const contrast = Math.sqrt(Math.max(0, sum2 / n - light * light));
  // yorugʻlikka bogʻliq boʻlmasin: chegara va tiniqlik yorqinlikka nisbatan oʻlchanadi
  const k = 128 / Math.max(20, light);
  const edgeT = 0.3 * Math.max(20, light);
  const cols = new Uint16Array(w);

  // Laplasian dispersiyasi + chegaralar zichligi
  let ls = 0;
  let ls2 = 0;
  let ln = 0;
  let edge = 0;
  const rows = new Float32Array(h);
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
    let rowE = 0;
    for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
      const i = y * w + x;
      const lap = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i];
      ls += lap;
      ls2 += lap * lap;
      ln++;
      const gy = Math.abs(g[i + w] - g[i - w]);
      const gx = Math.abs(g[i + 1] - g[i - 1]);
      if (gx + gy > edgeT) {
        edge++;
        cols[x]++;
      }
      rowE += gy;
    }
    rows[y] = rowE;
  }
  const mean = ls / ln;
  const sharp = (ls2 / ln - mean * mean) * k * k;
  const edges = edge / ln;
  // yozuvli ustunlar — butun kadr eni boʻyicha (uzoqdan olinsa yozuv oʻrtada toʻplanib qoladi)
  let first = -1;
  let last = -1;
  const need = Math.max(2, (y1 - y0) * 0.01);
  for (let x = 0; x < w; x++)
    if (cols[x] >= need) {
      if (first < 0) first = x;
      last = x;
    }
  const spread = first < 0 ? 0 : (last - first + 1) / w;

  // qatorlar davri: satr profilining avtokorrelyatsiyasi (yozuv qatorlari takrorlanadi)
  const prof: number[] = [];
  for (let y = y0; y < y1; y++) prof.push(rows[y]);
  const pm = prof.reduce((a, b) => a + b, 0) / prof.length;
  const p = prof.map((v) => v - pm);
  let base = 0;
  for (const v of p) base += v * v;
  let best = 0;
  let bestLag = 0;
  const maxLag = Math.floor(p.length / 3);
  let prev = Infinity;
  let rising = false;
  for (let lag = 3; lag < maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < p.length; i++) s += p[i] * p[i + lag];
    const r = base ? s / base : 0;
    // birinchi mahalliy choʻqqi (qatorlar davri), yetarlicha kuchli boʻlsa
    if (r > prev) rising = true;
    else if (rising && prev > 0.12 && prev > best) {
      best = prev;
      bestLag = lag - 1;
      break;
    }
    prev = r;
  }
  const line = bestLag ? bestLag / h : 0;

  return { light, glare: hot / n, sharp, line, edges, spread, contrast: contrast * k };
}

/** bir necha kadr boʻyicha silliqlash (koʻrsatkich sakramasin) */
export function smooth(prev: Metrics | null, m: Metrics, k = 0.35): Metrics {
  if (!prev) return m;
  const mix = (a: number, b: number) => a + (b - a) * k;
  return {
    light: mix(prev.light, m.light),
    glare: mix(prev.glare, m.glare),
    sharp: mix(prev.sharp, m.sharp),
    // qator davri goh topiladi, goh yoʻq: topilmasa avvalgisi qoladi
    line: m.line ? (prev.line ? mix(prev.line, m.line) : m.line) : prev.line * 0.9,
    edges: mix(prev.edges, m.edges),
    spread: mix(prev.spread, m.spread),
    contrast: mix(prev.contrast, m.contrast),
  };
}

export function issues(m: Metrics, tilt?: number | null): IssueCode[] {
  const out: IssueCode[] = [];
  if (m.light < LIMITS.dark) out.push("dark");
  else if (m.light > LIMITS.bright) out.push("bright");
  if (m.glare > LIMITS.glare) out.push("glare");
  if (m.contrast < LIMITS.contrast) out.push("noPage");
  else if (m.sharp < LIMITS.blur) out.push("blur");
  else {
    if ((m.line && m.line < LIMITS.far) || m.spread < LIMITS.spread) out.push("far");
    else if (m.line > LIMITS.close) out.push("close");
  }
  if (tilt != null && tilt > LIMITS.tilt) out.push("tilt");
  return out;
}

/** 0..1 — har bir koʻrsatkich qanchalik yaxshi (ekrandagi kichik chiziqchalar uchun) */
export function scores(m: Metrics, tilt?: number | null) {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const light = m.light < 128 ? clamp((m.light - 40) / (LIMITS.dark + 40 - 40)) : clamp((250 - m.light) / (250 - LIMITS.bright));
  return {
    light: clamp(light) * clamp(1 - (m.glare - 0.01) / (LIMITS.glare * 1.5)),
    sharp: clamp(m.sharp / (LIMITS.blur * 2.5)),
    size: m.spread < LIMITS.spread ? clamp(m.spread / LIMITS.spread) * 0.7 : !m.line ? 0.6 : m.line < LIMITS.far ? clamp(m.line / LIMITS.far) * 0.7 : m.line > LIMITS.close ? clamp(1 - (m.line - LIMITS.close) / LIMITS.close) * 0.7 : 1,
    level: tilt == null ? 1 : clamp(1 - (tilt - 6) / (LIMITS.tilt * 1.4)),
  };
}

/** tayyor rasmni tekshirish (galereyadan tanlanganda) */
export async function checkFile(file: Blob): Promise<IssueCode[]> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { g, w, h } = grab(bmp, bmp.width, bmp.height);
    return issues(measure(g, w, h)).filter((c) => c !== "tilt");
  } finally {
    bmp.close();
  }
}
