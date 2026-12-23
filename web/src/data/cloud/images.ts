import { cloud } from "./session";

/**
 * Daftar rasmini yuklashdan oldin brauzerda siqamiz: uzun tomoni 1600 px, WebP ~0.8.
 * Odatda 3–6 MB → 150–300 KB: R2'ning bepul 10 GB'i uzoqqa yetadi.
 */
export async function compress(file: File, max = 1600, quality = 0.8): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
  // Safari WebP yozmasa — JPEG
  if (blob && blob.type === "image/webp") return blob;
  return (await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality))) ?? file;
}

/** Rasmni R2'ga yuklaydi (imzolangan havola orqali, server orqali o'tmaydi); kalitni qaytaradi */
export async function uploadImage(file: File): Promise<string> {
  const blob = await compress(file);
  const type = ["image/webp", "image/jpeg", "image/png"].includes(blob.type) ? blob.type : "image/jpeg";
  const p = await cloud<{ key: string; url: string; headers: Record<string, string> }>("/uploads/presign", { content_type: type, size: blob.size });
  const res = await fetch(p.url, { method: "PUT", body: blob, headers: p.headers });
  if (!res.ok) throw new Error("Rasmni yuklab bo'lmadi, internetni tekshirib qayta urinib ko'ring");
  return p.key;
}

/** Topshiriq sahifalarini ko'rish uchun 10 daqiqalik havolalar */
export async function pageUrls(classId: string, submissionId: string): Promise<string[]> {
  return (await cloud<{ urls: string[] }>("/uploads/view", { class_id: classId, submission_id: submissionId })).urls;
}
