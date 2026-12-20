import { Link } from "react-router-dom";
import { Uchqun } from "./Uchqun";
import { t } from "@/i18n";

export function Logo({ to = "/", compact, responsive }: { to?: string; compact?: boolean; responsive?: boolean }) {
  return (
    <Link to={to} className="inline-flex min-h-11 items-center gap-2 rounded-[12px] pr-1" aria-label={t.app.name}>
      <Uchqun size={30} animate={false} />
      {!compact && <span className={`font-display text-[17px] font-bold tracking-tight ${responsive ? "hidden sm:inline" : ""}`}>{t.app.name}</span>}
    </Link>
  );
}
