import type { Skill, Topic, TopicId } from "../types";

export const TOPIC_IDS: TopicId[] = ["fractions", "percent", "proportion", "equations", "powers", "polynomials", "functions", "triangles"];

export const topics: Topic[] = [
  { id: "fractions", grade: 8, name: "Kasrlar", subject: "Matematika" },
  { id: "percent", grade: 8, name: "Foizlar", subject: "Matematika" },
  { id: "proportion", grade: 8, name: "Proporsiya", subject: "Matematika" },
  { id: "equations", grade: 8, name: "Tenglamalar", subject: "Matematika" },
  { id: "powers", grade: 8, name: "Darajalar", subject: "Matematika" },
  { id: "polynomials", grade: 8, name: "Koʻphadlar", subject: "Matematika" },
  { id: "functions", grade: 8, name: "Funksiyalar", subject: "Matematika" },
  { id: "triangles", grade: 8, name: "Uchburchaklar", subject: "Matematika" },
];

export const topicName = (id: TopicId) => topics.find((t) => t.id === id)?.name ?? id;

export const skills: Skill[] = [
  { id: "fr-add", topic_id: "fractions", name: "Kasrlarni qoʻshish va ayirish" },
  { id: "fr-mul", topic_id: "fractions", name: "Kasrlarni koʻpaytirish va boʻlish" },
  { id: "fr-red", topic_id: "fractions", name: "Kasrlarni qisqartirish" },
  { id: "pc-find", topic_id: "percent", name: "Sonning foizini topish" },
  { id: "pc-word", topic_id: "percent", name: "Foizga oid masalalar" },
  { id: "pr-basic", topic_id: "proportion", name: "Proporsiya xossasi" },
  { id: "pr-word", topic_id: "proportion", name: "Toʻgʻri va teskari proporsionallik" },
  { id: "eq-lin", topic_id: "equations", name: "Chiziqli tenglamalar" },
  { id: "eq-quad", topic_id: "equations", name: "Kvadrat tenglamalar" },
  { id: "pw-rules", topic_id: "powers", name: "Daraja xossalari" },
  { id: "pw-neg", topic_id: "powers", name: "Manfiy koʻrsatkichli daraja" },
  { id: "pl-mul", topic_id: "polynomials", name: "Koʻphadlarni koʻpaytirish" },
  { id: "pl-fsu", topic_id: "polynomials", name: "Qisqa koʻpaytirish formulalari" },
  { id: "fn-lin", topic_id: "functions", name: "Chiziqli funksiya" },
  { id: "fn-val", topic_id: "functions", name: "Funksiya qiymatini topish" },
  { id: "tr-angle", topic_id: "triangles", name: "Burchaklar yigʻindisi" },
  { id: "tr-pyth", topic_id: "triangles", name: "Pifagor teoremasi" },
];

export const subjectColors: Record<string, string> = {
  Matematika: "var(--primary)",
  Fizika: "var(--info)",
  "Ona tili": "var(--violet)",
  "Ingliz tili": "var(--success)",
};
