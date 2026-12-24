import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ChevronsLeft, ChevronsRight, LogOut, Search, type LucideIcon } from "lucide-react";
import { Logo } from "@/design/Logo";
import { Avatar } from "@/design/ui/Avatar";
import { Badge } from "@/design/ui/Badge";
import { Tooltip } from "@/design/ui/Tooltip";
import { FlameIcon } from "@/design/Uchqun";
import { cn } from "@/design/ui/cn";
import { ThemeToggle } from "@/app/ThemeToggle";
import { DemoSwitch } from "@/app/DemoSwitch";
import { useUi } from "@/app/store";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { CommandPalette } from "./CommandPalette";
import { InstallBanner } from "./InstallBanner";
import type { Role } from "@/data/types";
import { t } from "@/i18n";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  center?: boolean;
  end?: boolean;
  badge?: number;
}

function SideLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          "relative flex h-12 items-center gap-3 rounded-[14px] px-3.5 text-[15px] font-semibold transition-colors",
          isActive ? "text-primary-ink" : "text-muted hover:bg-surface-2 hover:text-text",
          collapsed && "justify-center px-0",
        )
      }
    >
      {({ isActive }) => (
        <>
          {/* ixcham holatda layoutId animatsiyasi butun menyu balandligiga choʻzilib qolardi — oddiy fon */}
          {isActive &&
            (collapsed ? (
              <span className="absolute inset-0 rounded-[14px] bg-primary-soft" />
            ) : (
              <motion.span layoutId="side-active" className="absolute inset-0 rounded-[14px] bg-primary-soft" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
            ))}
          <item.icon className="relative size-5 shrink-0" />
          {!collapsed && <span className="relative flex-1 truncate">{item.label}</span>}
          {!!item.badge && (
            <span className={cn("relative grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white tnum", collapsed && "absolute right-2 top-1.5 h-4 min-w-4 px-1 text-[10px]")}>
              {item.badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
  // Tooltip (asChild) NavLink'ning funksiya-className'ini satrga aylantirib yuborardi: oʻrab beramiz
  return collapsed ? (
    <Tooltip content={item.label} side="right">
      <span className="block">{link}</span>
    </Tooltip>
  ) : (
    link
  );
}

function BottomNav({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label={t.nav.mainNav} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 backdrop-blur-xl safe-bottom">
      <ul className="mx-auto grid max-w-lg grid-cols-5 items-end px-2">
        {items.map((it) =>
          it.center ? (
            <li key={it.to} className="flex justify-center">
              <NavLink to={it.to} aria-label={it.label} className="group -mt-5 flex flex-col items-center gap-1 pb-1.5">
                {({ isActive }) => (
                  <>
                    <motion.span whileTap={{ scale: 0.92 }} className={cn("grid size-14 place-items-center rounded-full bg-cta text-on-primary shadow-[0_10px_24px_-8px_rgba(226,70,42,0.65)] ring-4 ring-bg", isActive && "ring-primary-soft")}>
                      <it.icon className="size-6" />
                    </motion.span>
                    <span className="text-[11px] font-semibold text-text">{it.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ) : (
            <li key={it.to}>
              <NavLink to={it.to} end={it.end} className={({ isActive }) => cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold", isActive ? "text-primary-ink" : "text-muted")}>
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="bottom-active" className="absolute top-0 h-1 w-8 rounded-b-full bg-primary" />}
                    <span className="relative">
                      <it.icon className="size-[22px]" />
                      {!!it.badge && <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-bold text-white">{it.badge}</span>}
                    </span>
                    <span className="max-w-full truncate px-1">{it.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

function TopNavDesktop({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label={t.nav.mainNav} className="hidden items-center gap-1 md:flex">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          aria-label={it.label}
          className={({ isActive }) =>
            cn(
              "relative flex h-11 items-center gap-2 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors lg:px-4",
              it.center ? "bg-cta text-on-primary hover:brightness-110" : isActive ? "bg-primary-soft text-primary-ink" : "text-muted hover:bg-surface-2 hover:text-text",
            )
          }
        >
          <it.icon className="size-[18px] shrink-0" />
          <span className={cn(!it.center && "hidden lg:inline")}>{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return on;
}

export function AppShell({
  role,
  items,
  mobileItems,
  sidebar,
  userName,
  profileHref,
  topExtra,
  streak,
}: {
  role: Role;
  items: NavItem[];
  mobileItems?: NavItem[];
  sidebar?: boolean;
  userName: string;
  profileHref?: string;
  topExtra?: ReactNode;
  streak?: number;
}) {
  const userCollapsed = useUi((s) => s.sidebarCollapsed);
  // 768–1023 px (planshet, kichik noutbuk): yon menyu ikonkalar bilan, ixcham holda turadi
  const narrow = useMedia("(max-width: 1023px)");
  const collapsed = userCollapsed || narrow;
  const toggle = useUi((s) => s.toggleSidebar);
  const teacherPlan = useUi((s) => s.teacherPlan);
  const [cmdk, setCmdk] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);

  useEffect(() => {
    if (role !== "teacher") return;
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdk((v) => !v);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [role]);

  const sideW = collapsed ? 84 : 264;

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only z-[90] rounded-[12px] bg-surface px-4 py-3 font-semibold focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        {t.nav.skipToContent}
      </a>

      {sidebar && (
        <motion.aside
          aria-label={t.nav.mainNav}
          className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-border bg-surface/70 px-3 py-4 backdrop-blur-xl md:flex"
          animate={{ width: sideW }}
          initial={false}
          transition={{ type: "spring", stiffness: 400, damping: 40 }}
        >
          <div className={cn("flex items-center px-1.5", collapsed ? "justify-center" : "justify-between")}>
            <Logo to={`/${role}`} compact={collapsed} />
          </div>
          <div className="mt-6">
            {items
              .filter((i) => i.center)
              .map((it) => {
                const btn = (
                  <NavLink key={it.to} to={it.to} className={cn("flex h-12 items-center justify-center gap-2 rounded-[14px] bg-cta font-semibold text-on-primary shadow-[0_10px_24px_-10px_rgba(226,70,42,0.7)] transition-[filter] hover:brightness-110", !collapsed && "px-4")}>
                    <it.icon className="size-5" />
                    {!collapsed && it.label}
                  </NavLink>
                );
                return collapsed ? <Tooltip key={it.to} content={it.label} side="right">{btn}</Tooltip> : btn;
              })}
          </div>
          <nav className="mt-4 flex flex-1 flex-col gap-1">
            {items
              .filter((i) => !i.center)
              .map((it) => (
                <SideLink key={it.to} item={it} collapsed={collapsed} />
              ))}
          </nav>
          <button
            type="button"
            onClick={toggle}
            hidden={narrow}
            aria-label={collapsed ? t.nav.expand : t.nav.collapse}
            className={cn("flex h-11 items-center gap-2 rounded-[12px] px-3 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text", collapsed && "justify-center px-0")}
          >
            {collapsed ? <ChevronsRight className="size-5" /> : <ChevronsLeft className="size-5" />}
            {!collapsed && t.nav.collapse}
          </button>
        </motion.aside>
      )}

      <div className={cn("transition-[padding] duration-300", sidebar && (collapsed ? "md:pl-[84px]" : "md:pl-[264px]"))}>
        <header className="sticky top-0 z-30 border-b border-transparent bg-bg/80 backdrop-blur-xl [@supports(backdrop-filter:blur(0))]:bg-bg/70">
          <div className={cn("mx-auto flex h-16 items-center gap-2 px-4 md:px-6", sidebar ? "max-w-7xl" : "max-w-6xl")}>
            <div className={cn(sidebar && "md:hidden")}>
              <Logo to={`/${role}`} responsive />
            </div>
            {!sidebar && <TopNavDesktop items={items} />}
            {role === "teacher" && (
              <button
                type="button"
                onClick={() => setCmdk(true)}
                className="ml-1 hidden h-11 min-w-0 max-w-sm flex-1 items-center gap-2 rounded-[14px] border border-border bg-surface px-3.5 text-sm text-muted shadow-soft-sm transition-colors hover:border-border-strong md:flex"
              >
                <Search className="size-4 shrink-0" />
                <span className="flex-1 truncate text-left">{t.nav.searchHint}</span>
                <kbd className="rounded-[6px] border border-border bg-surface-2 px-1.5 text-[11px] font-semibold">Ctrl K</kbd>
              </button>
            )}
            <div className="ml-auto flex min-w-0 items-center gap-0.5 sm:gap-1">
              <div className="hidden xl:block"><DemoSwitch /></div>
              <div className="xl:hidden"><DemoSwitch compact /></div>
              {role === "teacher" && (
                <>
                  <button type="button" onClick={() => setCmdk(true)} aria-label={t.common.search} className="grid size-11 place-items-center rounded-[12px] hover:bg-surface-2 md:hidden">
                    <Search className="size-5" />
                  </button>
                  <Link to="/teacher/profile#plan" className="hidden xl:block">
                    <Badge tone={teacherPlan === "pro" ? "violet" : teacherPlan === "standard" ? "primary" : "neutral"}>{t.nav.plan(t.pricing.plans[teacherPlan])}</Badge>
                  </Link>
                </>
              )}
              {streak !== undefined && (
                <span className="hidden items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-display text-sm font-bold text-primary-ink sm:flex" aria-label={t.teacher.student.days(streak)}>
                  <FlameIcon size={18} /> {streak}
                </span>
              )}
              {topExtra}
              <ThemeToggle />
              <NotificationBell role={role} />
              {!profileHref && (
                <button type="button" onClick={() => { useUi.getState().signOut(); nav("/welcome"); }} aria-label={t.auth.logout} title={t.auth.logout} className="grid size-11 place-items-center rounded-[12px] text-muted hover:bg-surface-2 hover:text-text">
                  <LogOut className="size-5" />
                </button>
              )}
              {profileHref && (
                <Link to={profileHref} aria-label={t.nav.profile} className={cn("ml-1 rounded-full", sidebar && "hidden sm:block")}>
                  <span aria-hidden><Avatar name={userName} size={36} color={role === "student" ? "#7B5CC4" : "#E2462A"} /></span>
                </Link>
              )}
            </div>
          </div>
        </header>

        <main id="main" className={cn("mx-auto px-4 pt-4 md:px-6 md:pt-6", items.length ? "pb-28" : "pb-12", sidebar ? "max-w-7xl md:pb-12" : "max-w-6xl md:pb-12")}>
          <InstallBanner />
          <Outlet />
        </main>
      </div>

      {items.length > 0 && (
        <div className="md:hidden">
          <BottomNav items={mobileItems ?? items} />
        </div>
      )}

      {role === "teacher" && <CommandPalette open={cmdk} onOpenChange={setCmdk} />}
    </div>
  );
}
