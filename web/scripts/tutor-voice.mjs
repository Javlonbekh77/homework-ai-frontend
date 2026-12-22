#!/usr/bin/env node
/**
 * Uchqun doskasi darslariga ElevenLabs ovozi.
 *
 *   ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... node scripts/tutor-voice.mjs [kasrlar tenglama] [--force] [--dry]
 *
 * Har dars qadamining "say" matni → public/tutor/voice/<dars>/<qadam>.mp3
 * va soʻzma-soʻz vaqtlar → manifest.json (pleyer subtitr va doska harakatlarini shu vaqtlarga moslaydi).
 *
 * Kalit FAQAT muhit oʻzgaruvchisidan olinadi: kodda, logda, gitda boʻlmaydi.
 * Matni oʻzgarmagan qadam qayta yozilmaydi (manifestdagi "hash"), ya'ni kredit behuda sarflanmaydi.
 * --dry: hech narsa yubormaydi, faqat nechta belgi ketishini koʻrsatadi.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lessonsDir = join(root, "src/features/tutor/lessons");
const outRoot = join(root, "public/tutor/voice");

const args = process.argv.slice(2);
const force = args.includes("--force");
const dry = args.includes("--dry");
const only = args.filter((a) => !a.startsWith("--"));

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID;
// Oʻzbek tilini qaysi model yaxshi oʻqishini avval bitta qadamda sinab koʻring (eleven_v3 / eleven_multilingual_v2)
const MODEL = process.env.ELEVENLABS_MODEL || "eleven_v3";

if (!dry && (!KEY || !VOICE)) {
  console.error("ELEVENLABS_API_KEY va ELEVENLABS_VOICE_ID muhit oʻzgaruvchilarini bering (yoki --dry).");
  process.exit(1);
}

const hash = (s) => createHash("sha1").update(`${MODEL}|${VOICE}|${s}`).digest("hex").slice(0, 12);

/** belgilar vaqti → soʻzlar vaqti (ms). Soʻzlar pleyerdagidek boʻsh joy boʻyicha ajratiladi. */
function toWords(text, al) {
  const chars = al.characters;
  const st = al.character_start_times_seconds;
  const en = al.character_end_times_seconds;
  const out = [];
  let cur = null;
  for (let i = 0; i < chars.length; i++) {
    if (/\s/.test(chars[i])) {
      if (cur) out.push(cur), (cur = null);
      continue;
    }
    if (!cur) cur = { word: "", start: Math.round(st[i] * 1000), end: 0 };
    cur.word += chars[i];
    cur.end = Math.round(en[i] * 1000);
  }
  if (cur) out.push(cur);
  const expected = text.split(/\s+/).filter(Boolean);
  if (out.length !== expected.length) throw new Error(`soʻzlar soni mos emas: ${out.length} ≠ ${expected.length}`);
  return out.map((w, i) => ({ ...w, word: expected[i] }));
}

async function speak(text) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(VOICE)}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": KEY, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.35 } }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const d = await r.json();
  return { audio: Buffer.from(d.audio_base64, "base64"), al: d.alignment };
}

const files = readdirSync(lessonsDir).filter((f) => f.endsWith(".json"));
let chars = 0;
for (const f of files) {
  const id = f.replace(/\.json$/, "");
  if (only.length && !only.includes(id)) continue;
  const lesson = JSON.parse(readFileSync(join(lessonsDir, f), "utf8"));
  const dir = join(outRoot, id);
  const manPath = join(dir, "manifest.json");
  const man = existsSync(manPath) ? JSON.parse(readFileSync(manPath, "utf8")) : { steps: {} };
  mkdirSync(dir, { recursive: true });
  for (const step of lesson.steps) {
    const h = hash(step.say);
    if (!force && man.steps[step.id]?.hash === h && existsSync(join(dir, man.steps[step.id].audio))) continue;
    chars += step.say.length;
    if (dry) {
      console.log(`[dry] ${id}/${step.id}: ${step.say.length} belgi`);
      continue;
    }
    const { audio, al } = await speak(step.say);
    const file = `${step.id}.mp3`;
    writeFileSync(join(dir, file), audio);
    man.steps[step.id] = { audio: file, hash: h, words: toWords(step.say, al) };
    writeFileSync(manPath, JSON.stringify(man, null, 1));
    console.log(`✓ ${id}/${step.id}`);
  }
}
console.log(dry ? `Jami: ${chars} belgi yuboriladi.` : `Tayyor (${chars} belgi).`);
