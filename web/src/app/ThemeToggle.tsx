import { Moon, Sun, Monitor } from "lucide-react";
import { useUi } from "./store";
import { Menu } from "@/design/ui/Menu";
import { Button } from "@/design/ui/Button";
import { t } from "@/i18n";

export function ThemeToggle() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <Menu
      label={t.theme.label}
      header={t.theme.label}
      trigger={
        <Button variant="ghost" size="icon" aria-label={t.theme.label}>
          <Icon className="size-5" />
        </Button>
      }
      items={[
        { key: "light", label: t.theme.light, icon: <Sun className="size-4" />, active: theme === "light", onSelect: () => setTheme("light") },
        { key: "dark", label: t.theme.dark, icon: <Moon className="size-4" />, active: theme === "dark", onSelect: () => setTheme("dark") },
        { key: "system", label: t.theme.system, icon: <Monitor className="size-4" />, active: theme === "system", onSelect: () => setTheme("system") },
      ]}
    />
  );
}
