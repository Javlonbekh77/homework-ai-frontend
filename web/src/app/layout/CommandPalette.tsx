import * as RD from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, ClipboardCheck, FilePlus2, GraduationCap, Library, Moon, NotebookPen, Search, Users, type LucideIcon } from "lucide-react";
import { api } from "@/data/api";
import { Avatar } from "@/design/ui/Avatar";
import { cn } from "@/design/ui/cn";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

interface Item {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  avatar?: boolean;
  run: () => void;
}

/** Ctrl+K buyruqlar paneli: oʻquvchi, sinf yoki vazifani tez topish va tez amallar */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const { data: results = [], isFetching } = useQuery({ queryKey: ["search", q], queryFn: () => api.search(q), enabled: q.trim().length > 0, placeholderData: (p) => p });

  const go = (href: string) => () => {
    onOpenChange(false);
    nav(href);
  };

  const items: Item[] = useMemo(() => {
    const actions: Item[] = [
      { id: "a1", group: t.cmdk.actions, title: t.cmdk.newHomework, icon: NotebookPen, run: go("/teacher/check/homework") },
      { id: "a2", group: t.cmdk.actions, title: t.cmdk.checkTest, icon: ClipboardCheck, run: go("/teacher/check/test") },
      { id: "a3", group: t.cmdk.actions, title: t.cmdk.newClass, icon: FilePlus2, run: go("/teacher/classes?new=1") },
      { id: "a4", group: t.cmdk.actions, title: t.cmdk.openReview, icon: BookOpenCheck, run: go("/teacher/pending") },
      { id: "a5", group: t.cmdk.actions, title: t.cmdk.openBank, icon: Library, run: go("/teacher/bank") },
      { id: "a6", group: t.cmdk.actions, title: t.cmdk.toggleTheme, icon: Moon, run: () => setTheme(theme === "dark" ? "light" : "dark") },
    ];
    const s = q.trim().toLowerCase();
    const filteredActions = s ? actions.filter((a) => a.title.toLowerCase().includes(s)) : actions;
    const found: Item[] = s
      ? results.map((r) => ({
          id: r.id,
          group: r.kind === "student" ? t.cmdk.students : r.kind === "class" ? t.cmdk.classes : t.cmdk.homeworks,
          title: r.title,
          subtitle: r.subtitle,
          icon: r.kind === "class" ? Users : r.kind === "homework" ? NotebookPen : GraduationCap,
          avatar: r.kind === "student",
          run: go(r.href),
        }))
      : [];
    return [...found, ...filteredActions];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, results, theme]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    if (!open) setQ("");
  }, [open]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const groups = [...new Set(items.map((i) => i.group))];

  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-[60] bg-[rgba(42,28,19,0.35)] backdrop-blur-[2px] dark:bg-black/60" />
        <RD.Content asChild aria-describedby={undefined}>
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 36 }}
            className="fixed left-1/2 top-[12vh] z-[61] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-[22px] border border-border bg-surface shadow-soft-lg"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(items.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                items[active]?.run();
              }
            }}
          >
            <RD.Title className="sr-only">{t.cmdk.placeholder}</RD.Title>
            <div className="flex items-center gap-3 border-b border-border px-4">
              <Search className={cn("size-5 text-muted", isFetching && "animate-pulse text-primary")} />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t.cmdk.placeholder}
                className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
                role="combobox"
                aria-expanded
                aria-controls="cmdk-list"
                aria-activedescendant={items[active] ? `cmdk-${items[active].id}` : undefined}
              />
              <kbd className="hidden rounded-[6px] border border-border px-1.5 py-0.5 text-xs text-muted sm:block">Esc</kbd>
            </div>
            <div ref={listRef} id="cmdk-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
              {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">{t.cmdk.empty}</p>}
              {groups.map((g) => (
                <div key={g} className="mb-1">
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{g}</p>
                  {items.map((it, idx) =>
                    it.group !== g ? null : (
                      <div
                        key={it.id}
                        id={`cmdk-${it.id}`}
                        data-idx={idx}
                        role="option"
                        aria-selected={idx === active}
                        onMouseMove={() => setActive(idx)}
                        onClick={it.run}
                        className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2", idx === active && "bg-surface-2")}
                      >
                        {it.avatar ? <Avatar name={it.title} size={32} /> : it.icon && <span className="grid size-8 place-items-center rounded-[10px] bg-primary-soft text-primary-ink"><it.icon className="size-4" /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{it.title}</span>
                          {it.subtitle && <span className="block truncate text-xs text-muted">{it.subtitle}</span>}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              ))}
            </div>
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted">{t.cmdk.hint}</p>
          </motion.div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
