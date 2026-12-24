/**
 * Qurilmada saqlanadigan ro'yxatlar (vazifa qoralamalari, repetitor darslari, Telegram guruhlar) haqiqiy hisobda
 * bazaga ham yoziladi: boshqa telefondan kirsa ham joyida turadi, boshqa odam kirsa — ko'rinmaydi.
 */
import type { Role } from "@/data/types";
import { CLOUD } from "@/data/cloud/config";
import { jsonSize, MAX_JSON, readPersonal, writePersonal } from "@/data/cloud/personal";
import { useSession } from "@/data/cloud/session";

const OWNER = "sc-store-uid";
type Data = Record<string, unknown>;
interface Store { getState: () => object; setState: (s: never) => void; subscribe: (f: () => void) => () => void }
interface Spec { id: string; role: Role; store: () => Promise<Store>; empty: Data }

const SPECS: Spec[] = [
  { id: "tasks", role: "teacher", store: async () => (await import("@/features/teacher/tasks/taskStore")).useTasks as unknown as Store, empty: { tasks: [], pending: [] } },
  { id: "groups", role: "teacher", store: async () => (await import("@/features/telegram/classGroups")).useClassGroups as unknown as Store, empty: { links: {}, sent: {} } },
  { id: "lessons", role: "student", store: async () => (await import("@/features/tutor/store")).useLessons as unknown as Store, empty: { lessons: [] } },
];

const pick = (st: object, keys: string[]) => Object.fromEntries(keys.map((k) => [k, (st as Data)[k]]));

/** sig'masa eng uzun ro'yxatning eskilarini tashlaymiz (yangilari boshida turadi) */
function fit(d: Data): Data {
  const out = { ...d };
  while (jsonSize(out) > MAX_JSON) {
    const [k, v] = Object.entries(out).filter((e): e is [string, unknown[]] => Array.isArray(e[1]) && e[1].length > 1).sort((a, b) => jsonSize(b[1]) - jsonSize(a[1]))[0] ?? [];
    if (!k || !v) break;
    out[k] = v.slice(0, Math.floor(v.length * 0.8));
  }
  return out;
}

let active: { uid: string; stop: () => void; flush: () => Promise<void> } | null = null;
let run = 0;

async function start(uid: string, role: Role) {
  const my = ++run;
  const mine = localStorage.getItem(OWNER) === uid;
  const parts: { stop: () => void; flush: () => Promise<void> }[] = [];
  active = { uid, stop: () => parts.forEach((p) => p.stop()), flush: async () => void (await Promise.all(parts.map((p) => p.flush()))) };
  await Promise.all(
    SPECS.filter((s) => s.role === role).map(async (spec) => {
      const store = await spec.store();
      const keys = Object.keys(spec.empty);
      if (!mine) store.setState(spec.empty as never);
      const saved = await readPersonal<Data>(spec.id).catch(() => undefined);
      if (my !== run) return;
      if (saved) store.setState(pick({ ...spec.empty, ...saved }, keys) as never);
      let last = JSON.stringify(pick(store.getState(), keys));
      let timer = 0;
      const save = async () => {
        window.clearTimeout(timer);
        timer = 0;
        const now = pick(store.getState(), keys);
        const json = JSON.stringify(now);
        if (json === last) return;
        const before = last;
        last = json;
        await writePersonal(spec.id, fit(now)).catch(() => { last = before; });
      };
      // internet yo'qligida o'qib bo'lmagan bo'lsa, bazadagini eski nusxa bilan bosib yubormaymiz
      if (saved === undefined) return;
      const off = store.subscribe(() => { if (!timer) timer = window.setTimeout(() => void save(), 1500); });
      parts.push({ stop: () => { off(); window.clearTimeout(timer); }, flush: save });
    }),
  );
  if (my === run) localStorage.setItem(OWNER, uid);
}

/** Chiqishdan oldin: oxirgi o'zgarishlarni yozamiz va qurilmadagi nusxani tozalaymiz */
export async function endSync() {
  run++;
  const a = active;
  active = null;
  if (!a) return;
  await Promise.race([a.flush(), new Promise((r) => setTimeout(r, 4000))]).catch(() => undefined);
  a.stop();
  localStorage.removeItem(OWNER);
  await Promise.all(SPECS.map(async (s) => (await s.store()).setState(s.empty as never)));
}

export function initSync() {
  if (!CLOUD) return;
  const on = () => {
    const { status, uid, role } = useSession.getState();
    if (status === "in" && uid && role && active?.uid !== uid) {
      active?.stop();
      void start(uid, role);
    } else if (status === "out" && active) void endSync();
  };
  useSession.subscribe(on);
  on();
}
