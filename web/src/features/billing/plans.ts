import { t } from "@/i18n";
import type { StudentPlanId, TeacherPlanId } from "@/data/types";

export type Cell = boolean | string;

export interface PlanDef<Id extends string> {
  id: Id;
  name: string;
  blurb: string;
  monthly: number;
  highlight?: boolean;
  features: string[];
}

const p = t.pricing;

export const teacherPlans: PlanDef<TeacherPlanId>[] = [
  { id: "free", name: p.plans.free, blurb: p.blurbs.free, monthly: 0, features: [`${p.teacherRows[0]}: ${p.unlimited}`, p.teacherRows[1], `${p.teacherRows[7]}: 1`] },
  { id: "standard", name: p.plans.standard, blurb: p.blurbs.standard, monthly: 69000, highlight: true, features: [`${p.teacherRows[2]}: ${p.perMonthCount("300")}`, p.teacherRows[3], p.teacherRows[4], p.teacherRows[5], `${p.teacherRows[7]}: 5`] },
  { id: "pro", name: p.plans.pro, blurb: p.blurbs.pro, monthly: 99000, features: [`${p.teacherRows[2]}: ${p.perMonthCount("1 000")}`, p.teacherRows[6], p.teacherRows[8], p.teacherRows[9], p.teacherRows[10], `${p.teacherRows[7]}: ${p.unlimited}`] },
];

export const teacherMatrix: Cell[][] = [
  [p.unlimited, p.unlimited, p.unlimited],
  [true, true, true],
  [false, p.perMonthCount("300"), p.perMonthCount("1 000")],
  [false, true, true],
  [false, true, true],
  [p.view, true, true],
  [false, `— (${p.inHours})`, true],
  ["1", "5", p.unlimited],
  [false, false, true],
  [false, false, true],
  [false, false, true],
];

export const studentPlans: PlanDef<StudentPlanId>[] = [
  { id: "free", name: p.plans.free, blurb: p.blurbs.sfree, monthly: 0, features: p.studentRows.slice(0, 4) },
  { id: "plus", name: p.plans.plus, blurb: p.blurbs.plus, monthly: 30000, highlight: true, features: p.studentRows },
];

export const studentMatrix: Cell[][] = [
  [true, true],
  [true, true],
  [true, true],
  [true, true],
  [false, true],
  [false, true],
];

export const yearlyPerMonth = (m: number) => Math.round((m * 10) / 12 / 100) * 100;
export const money = (n: number) => n.toLocaleString("ru-RU").replace(/\u00a0/g, " ");
