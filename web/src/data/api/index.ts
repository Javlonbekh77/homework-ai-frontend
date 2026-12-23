import type { Api } from "./Api";
import { mockApi } from "./mockApi";
import { cloudApi } from "@/data/cloud/cloudApi";
import { CLOUD } from "@/data/cloud/config";

/**
 * Ilova boʻylab yagona API nuqtasi.
 * VITE_DATA=firebase — haqiqiy baza (Firestore + R2), aks holda namunaviy maʼlumotlar.
 */
export const api: Api = CLOUD ? cloudApi : mockApi;
export type { Api, QuestionFilters, PublishInput, CheckJobInput } from "./Api";
