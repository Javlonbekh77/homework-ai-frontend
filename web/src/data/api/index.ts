import type { Api } from "./Api";
import { mockApi } from "./mockApi";

/**
 * Ilova boʻylab yagona API nuqtasi.
 * Backend ulanganda: `export const api: Api = httpApi;`
 */
export const api: Api = mockApi;
export type { Api, QuestionFilters, PublishInput, CheckJobInput } from "./Api";
