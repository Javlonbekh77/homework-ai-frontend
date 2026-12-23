import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { TgGroup } from "@/data/api/omrReport";

/**
 * Har bir sinf — o'z Telegram guruhiga (odatda ota-onalar guruhi) ulanadi.
 * Tekshiruv tugagach bot xulosani shu guruhga yuboradi.
 * Hozircha o'qituvchi qurilmasida saqlanadi (bulut rejimida keyin Firestore'ga ko'chadi).
 */
export interface ClassLink {
  group: TgGroup;
  /** har tekshiruvdan keyin avtomatik yuborish */
  auto: boolean;
}

interface State {
  links: Record<string, ClassLink>;
  /** yuborilgan tekshiruvlar (qayta yubormaslik uchun) */
  sent: Record<string, string>;
  link: (classId: string, group: TgGroup) => void;
  unlink: (classId: string) => void;
  setAuto: (classId: string, auto: boolean) => void;
  markSent: (jobId: string) => void;
}

export const useClassGroups = create<State>()(
  persist(
    (set) => ({
      links: {},
      sent: {},
      link: (classId, group) => set((s) => ({ links: { ...s.links, [classId]: { group, auto: s.links[classId]?.auto ?? true } } })),
      unlink: (classId) =>
        set((s) => {
          const links = { ...s.links };
          delete links[classId];
          return { links };
        }),
      setAuto: (classId, auto) => set((s) => (s.links[classId] ? { links: { ...s.links, [classId]: { ...s.links[classId], auto } } } : s)),
      markSent: (jobId) => set((s) => ({ sent: { ...s.sent, [jobId]: new Date().toISOString() } })),
    }),
    { name: "sc-class-groups" },
  ),
);
