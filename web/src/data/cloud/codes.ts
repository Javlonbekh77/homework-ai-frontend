/** Qoʻshilish kodlari: adashtiradigan belgilar (0/O, 1/I/L) yoʻq */
const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function randomCode(n: number): string {
  let out = "";
  while (out.length < n) {
    // 248 = 31 × 8: undan kattasini tashlaymiz, shunda har belgi teng ehtimolli
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && out.length < n) out += ABC[b % 31];
  }
  return out;
}

export const cleanCode = (code: string) => code.trim().toUpperCase().replace(/[^A-Z0-9\u0400-\u04FF-]/g, "");
