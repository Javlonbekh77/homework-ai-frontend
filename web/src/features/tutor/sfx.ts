/**
 * Doska tovushlari — fayl yoʻq, hammasi WebAudio'da sintez qilinadi (tez, oflayn, litsenziyasiz).
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi: `unlock()` birinchi bosishda chaqiriladi.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const KEY = "sc-board-sound";

export const sound = {
  on: typeof localStorage === "undefined" ? true : localStorage.getItem(KEY) !== "off",
  /** ovozli dars oʻqilayotganda effektlar pastroq */
  duck: 1,
};

export function setSoundOn(v: boolean) {
  sound.on = v;
  localStorage.setItem(KEY, v ? "on" : "off");
  if (master) master.gain.value = v ? 0.55 : 0;
}

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = sound.on ? 0.55 : 0;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
}

/** brauzer ovozga ruxsat berdimi (sahifada hali bosilmagan boʻlsa — yoʻq) */
export function audioAllowed(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (ctx?.state === "running") return true;
  return ua ? ua.hasBeenActive : false;
}

function ready() {
  return ctx && master && sound.on && ctx.state === "running" ? ctx : null;
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak * sound.duck, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", peak = 0.3, to?: number) {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, peak, 0.008, dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(at: number, dur: number, filter: BiquadFilterType, freq: number, peak: number, q = 1, sweepTo?: number) {
  const c = ready();
  if (!c || !noiseBuf) return;
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  f.Q.value = q;
  const g = c.createGain();
  env(g, t, peak, 0.02, dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

export const sfx = {
  /** boʻr bilan yozish: qisqa "chiziq"lar */
  chalk(len = 0.9) {
    const n = Math.max(2, Math.round(len * 5));
    for (let i = 0; i < n; i++) noise(i * (len / n) + Math.random() * 0.04, 0.09 + Math.random() * 0.06, "bandpass", 2600 + Math.random() * 1800, 0.09, 1.4);
  },
  pop() {
    tone(620, 0, 0.14, "sine", 0.35, 180);
    noise(0, 0.03, "highpass", 3000, 0.08);
  },
  sparkle() {
    [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, 0.05 + i * 0.06, 0.25, "sine", 0.08));
  },
  whoosh(soft = false) {
    noise(0, 0.45, "bandpass", 400, soft ? 0.07 : 0.14, 0.8, 2400);
  },
  ding() {
    tone(1318, 0, 1.1, "sine", 0.16);
    tone(1975, 0.01, 0.8, "sine", 0.06);
  },
  cut() {
    noise(0, 0.05, "highpass", 2500, 0.12, 0.7);
    tone(1900, 0, 0.04, "triangle", 0.04);
  },
  thud() {
    tone(150, 0, 0.25, "sine", 0.4, 70);
    noise(0, 0.06, "lowpass", 600, 0.12);
  },
  clink() {
    tone(2400, 0, 0.18, "triangle", 0.08);
    tone(3100, 0.03, 0.15, "sine", 0.05);
  },
  step() {
    tone(880, 0, 0.08, "sine", 0.06, 1320);
  },
  wrong() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    [220, 185].forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12);
      g.gain.linearRampToValueAtTime(0.22 * sound.duck, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.22);
      o.connect(g).connect(master!);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.25);
    });
  },
  success() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, i === 3 ? 0.9 : 0.25, "triangle", 0.16));
    [1568, 2093].forEach((f, i) => tone(f, 0.5 + i * 0.08, 0.5, "sine", 0.05));
  },
};
