import { cn } from "./cn";

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

/** Initsiallar + generatsiya qilingan rangli shakl */
export function Avatar({ name, color, size = 40, className }: { name: string; color?: string; size?: number; className?: string }) {
  const hue = color ?? `hsl(${[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 70% 60%)`;
  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: hue }}
      aria-hidden
    >
      <svg className="absolute inset-0 opacity-30" viewBox="0 0 40 40" aria-hidden>
        <circle cx="34" cy="6" r="12" fill="white" />
        <circle cx="4" cy="38" r="9" fill="black" opacity="0.25" />
      </svg>
      <span className="relative" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.25)" }}>
        {initials(name)}
      </span>
    </span>
  );
}
