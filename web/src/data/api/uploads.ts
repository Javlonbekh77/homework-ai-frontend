/**
 * Tanlangan rasmlar (File) xotirada saqlanadi: sehrgar holati sessionStorage'da, lekin File'ni u yerga
 * yozib boʻlmaydi. Sahifa qayta yuklansa rasmlar yoʻqoladi — ekranda soni koʻrinadi, qayta tanlanadi.
 */
const store = new Map<string, File[]>();

export const uploads = {
  get: (key: string) => store.get(key) ?? [],
  add: (key: string, files: File[]) => store.set(key, [...(store.get(key) ?? []), ...files]),
  removeAt: (key: string, i: number) => store.set(key, (store.get(key) ?? []).filter((_, k) => k !== i)),
  clear: (prefix = "") => [...store.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => store.delete(k)),
};

/** Rasm koʻrinishi uchun URL (bir martalik keshlanadi) */
const urls = new WeakMap<File, string>();
export function previewUrl(f: File): string {
  let u = urls.get(f);
  if (!u) {
    u = URL.createObjectURL(f);
    urls.set(f, u);
  }
  return u;
}
