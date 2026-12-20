import confetti from "canvas-confetti";

const colors = ["#FF8A3D", "#E2462A", "#F5A524", "#2F9A68", "#FFE4CF"];

/** Muvaffaqiyat konfettisi; prefers-reduced-motion yoqilgan boʻlsa oʻchadi */
export function celebrate(power: "small" | "big" = "big") {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const base = { colors, disableForReducedMotion: true, zIndex: 80 };
  if (power === "small") {
    void confetti({ ...base, particleCount: 60, spread: 70, origin: { y: 0.7 }, scalar: 0.9 });
    return;
  }
  void confetti({ ...base, particleCount: 90, spread: 80, origin: { y: 0.65 } });
  window.setTimeout(() => {
    void confetti({ ...base, particleCount: 50, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    void confetti({ ...base, particleCount: 50, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
  }, 180);
}
