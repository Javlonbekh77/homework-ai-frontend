/** users/{uid}/store/{id}: shaxsiy yozuvlar (vazifa qoralamalari, blanklar, savollar, darslar), JSON matn sifatida */
import { sdk } from "./sdk";
import { currentUser } from "./session";

/** Firestore hujjati 1 MB gacha */
export const MAX_JSON = 900_000;
export const jsonSize = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

const ref = async (id: string) => {
  const [{ db, fs }, u] = await Promise.all([sdk(), currentUser()]);
  return { fs, db, uid: u.uid, doc: fs.doc(db, `users/${u.uid}/store/${id}`) };
};

export async function readPersonal<T>(id: string): Promise<T | null> {
  const { fs, doc } = await ref(id);
  const d = (await fs.getDoc(doc)).data();
  return d ? (JSON.parse(String(d.json)) as T) : null;
}
export async function writePersonal(id: string, value: unknown) {
  const { fs, doc } = await ref(id);
  await fs.setDoc(doc, { json: JSON.stringify(value), at: new Date().toISOString() });
}
export async function removePersonal(id: string) {
  const { fs, doc } = await ref(id);
  await fs.deleteDoc(doc);
}
/** `omr_…` kabi bir turdagi yozuvlar */
export async function listPersonal<T>(prefix: string): Promise<T[]> {
  const { fs, db, uid } = await ref("x");
  const id = fs.documentId();
  const q = fs.query(fs.collection(db, `users/${uid}/store`), fs.where(id, ">=", prefix), fs.where(id, "<", `${prefix}\uf8ff`));
  return (await fs.getDocs(q)).docs.map((d) => JSON.parse(String(d.data().json)) as T);
}
