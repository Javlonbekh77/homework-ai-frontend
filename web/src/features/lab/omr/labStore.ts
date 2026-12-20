import { create } from "zustand";
import type { OmrResult } from "@/data/api/labOmr";

/** Bitta yuborilgan rasm va unga kiritilgan toʻgʻri javoblar */
export type LabRead = {
  id: string; // read_id
  imageUrl: string; // object URL — faqat shu tabda, serverga qayta yuborilmaydi
  result: OmrResult;
  truths: Record<number, string>; // toʻgʻri javob (index boʻyicha)
  problems: Record<number, string>; // tuzatilgan misol raqami (kiritilmasa — oʻqilgani)
  extras: { misol: string; javob: string }[]; // topilmagan misollar (qoʻlda qoʻshilgan)
  realFile: string | null; // eval toʻplamiga saqlangan fayl (01_a.jpg)
  saved: boolean;
  at: number;
};

type LabState = {
  password: string | null;
  reads: LabRead[];
  activeId: string | null;
  threshold: number; // 0..100
  setPassword: (p: string | null) => void;
  addRead: (r: LabRead) => void;
  setActive: (id: string | null) => void;
  setTruth: (id: string, index: number, value: string) => void;
  setTruths: (id: string, truths: Record<number, string>) => void;
  markSaved: (id: string, realFile?: string) => void;
  setProblem: (id: string, index: number, value: string) => void;
  setExtras: (id: string, extras: LabRead["extras"]) => void;
  setThreshold: (v: number) => void;
};

const PW_KEY = "sc-lab-pw"; // sessionStorage: tab yopilganda unutiladi

export const useLab = create<LabState>((set) => ({
  password: typeof sessionStorage !== "undefined" ? sessionStorage.getItem(PW_KEY) : null,
  reads: [],
  activeId: null,
  threshold: 80,
  setPassword: (password) => {
    if (password) sessionStorage.setItem(PW_KEY, password);
    else sessionStorage.removeItem(PW_KEY);
    set({ password });
  },
  addRead: (r) => set((s) => ({ reads: [r, ...s.reads], activeId: r.id })),
  setActive: (activeId) => set({ activeId }),
  setTruth: (id, index, value) =>
    set((s) => ({ reads: s.reads.map((r) => (r.id === id ? { ...r, saved: false, truths: { ...r.truths, [index]: value } } : r)) })),
  setTruths: (id, truths) => set((s) => ({ reads: s.reads.map((r) => (r.id === id ? { ...r, saved: false, truths } : r)) })),
  markSaved: (id, realFile) =>
    set((s) => ({ reads: s.reads.map((r) => (r.id === id ? { ...r, saved: true, realFile: realFile ?? r.realFile } : r)) })),
  setProblem: (id, index, value) =>
    set((s) => ({ reads: s.reads.map((r) => (r.id === id ? { ...r, saved: false, problems: { ...r.problems, [index]: value } } : r)) })),
  setExtras: (id, extras) => set((s) => ({ reads: s.reads.map((r) => (r.id === id ? { ...r, saved: false, extras } : r)) })),
  setThreshold: (threshold) => set({ threshold }),
}));
