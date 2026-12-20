import type { Role } from "@/data/types";

/** Rol kartalari uchun original illyustratsiyalar */
export function RoleArt({ role }: { role: Role }) {
  if (role === "teacher")
    return (
      <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden>
        <rect x="14" y="10" width="92" height="58" rx="8" fill="var(--chalk-bg)" />
        <rect x="14" y="10" width="92" height="58" rx="8" fill="none" stroke="#8A6A3B" strokeWidth="4" />
        <path d="M28 30h30M28 42h22M28 54h26" stroke="var(--chalk)" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
        <path d="M72 40l8 8 14-16" stroke="#4CC48C" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="50" y="68" width="20" height="16" fill="#8A6A3B" />
        <circle cx="96" cy="18" r="10" fill="#FF8A3D" />
        <path d="M96 12v12M90 18h12" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  if (role === "student")
    return (
      <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden>
        <rect x="30" y="20" width="60" height="62" rx="16" fill="#FF8A3D" />
        <rect x="30" y="20" width="60" height="26" rx="13" fill="#E2462A" />
        <rect x="44" y="54" width="32" height="18" rx="6" fill="#FFE4CF" />
        <path d="M48 20c0-12 24-12 24 0" stroke="#8A6A3B" strokeWidth="5" fill="none" />
        <path d="M98 18l3 7 7 .6-5.4 4.6 1.7 7-6.3-3.8-6.3 3.8 1.7-7L82.6 25.6l7-.6z" fill="#F5A524" />
        <circle cx="20" cy="40" r="5" fill="#2F9A68" />
      </svg>
    );
  return (
    <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden>
      <circle cx="44" cy="30" r="12" fill="#C2417A" opacity="0.85" />
      <rect x="28" y="44" width="32" height="38" rx="14" fill="#C2417A" opacity="0.85" />
      <circle cx="78" cy="42" r="9" fill="#2E7F86" />
      <rect x="66" y="54" width="24" height="28" rx="11" fill="#2E7F86" />
      <path d="M60 14c-4-7-14-4-12 4 1 5 12 11 12 11s11-6 12-11c2-8-8-11-12-4z" fill="#FF6A52" />
    </svg>
  );
}
