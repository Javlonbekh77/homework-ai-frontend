import { sdk } from "./sdk";

/** Bitta Firestore hujjati 1 MB gacha: rasm shundan kichik boʻlishi shart (qoidalarda ham shu chegara) */
const MAX_BYTES = 900 * 1024;

export interface PageImage { type: string; data: Uint8Array }

/**
 * Daftar rasmini yuklashdan oldin brauzerda siqamiz: uzun tomoni 1600 px, WebP ~0.8.
 * Odatda 3–6 MB → 150–300 KB. Sigʻmasa sifatni pasaytirib qayta urinamiz.
 */
export async function compress(file: File): Promise<PageImage> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("Rasmni ochib boʻlmadi. Boshqa rasm tanlang yoki kamera bilan oling.");
  try {
    for (const [max, quality] of [[1600, 0.8], [1600, 0.6], [1280, 0.6], [1000, 0.5]]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * k);
      canvas.height = Math.round(bmp.height * k);
      canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const to = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
      let blob = await to("image/webp");
      // Safari WebP yozmasa — JPEG
      if (blob?.type !== "image/webp") blob = await to("image/jpeg");
      if (blob && blob.size <= MAX_BYTES) return { type: blob.type, data: new Uint8Array(await blob.arrayBuffer()) };
    }
  } finally {
    bmp.close();
  }
  throw new Error("Rasm juda katta, qayta oling");
}

/** Topshiriq sahifalari (brauzer ichidagi vaqtinchalik havolalar) */
export async function pageUrls(classId: string, submissionId: string, keys: string[]): Promise<string[]> {
  const { db, fs } = await sdk();
  const docs = await Promise.all(
    keys.filter((k) => k.startsWith("fs:")).map((k) => fs.getDoc(fs.doc(db, `classes/${classId}/submissions/${submissionId}/pages/${k.slice(3)}`))),
  );
  return docs.flatMap((d) => {
    const x = d.data() as { type: string; data: { toUint8Array(): Uint8Array } } | undefined;
    return x ? [URL.createObjectURL(new Blob([x.data.toUint8Array() as BlobPart], { type: x.type }))] : [];
  });
}
