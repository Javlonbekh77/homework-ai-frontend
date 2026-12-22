/** Koʻrib boʻlingan darslar (shu qurilmada) */
const KEY = "sc-tutor-done";

export function doneLessons(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function markDone(id: string) {
  const s = new Set(doneLessons());
  s.add(id);
  localStorage.setItem(KEY, JSON.stringify([...s]));
}
