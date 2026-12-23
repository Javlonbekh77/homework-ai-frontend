import { Link } from "react-router-dom";
import { Uchqun } from "./Uchqun";
import { t } from "@/i18n";

export function Logo({ to = "/", compact, responsive }: { to?: string; compact?: boolean; responsive?: boolean }) {
  return (
    <Link to={to} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 sm:gap-2 rounded-[12px] pr-1" aria-label={t.app.name}>
      <Uchqun size={30} animate={false} />
      {!compact && (
        <span className={`whitespace-nowrap font-display font-bold tracking-tight ${responsive ? "text-[15px] sm:text-[17px]" : "text-[17px]"}`}>
          {/* Uchqun ranglari: "Smart" — olov gradienti, "Check" — oddiy (qora) matn */}
          <span className="bg-gradient-to-b from-[#F5A524] to-[#F07A2B] bg-clip-text text-transparent">Smart</span>
          <span>Check</span>
        </span>
      )}
    </Link>
  );
}
