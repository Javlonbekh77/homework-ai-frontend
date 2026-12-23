import { useNavigate } from "react-router-dom";
import { Sparkles, GraduationCap, Backpack, HeartHandshake, Palette, DoorOpen } from "lucide-react";
import { useUi } from "./store";
import { Menu } from "@/design/ui/Menu";
import { t } from "@/i18n";
import type { Role } from "@/data/types";
import { CLOUD } from "@/data/cloud/config";

const homes: Record<Role, string> = { teacher: "/teacher", student: "/student", parent: "/parent" };

/** Faqat demo uchun: bitta havola bilan barcha ekranlarni koʻrsatish (haqiqiy bazada — yashirin) */
export function DemoSwitch(props: { compact?: boolean }) {
  return CLOUD ? null : <DemoMenu {...props} />;
}

function DemoMenu({ compact }: { compact?: boolean }) {
  const role = useUi((s) => s.role);
  const setRole = useUi((s) => s.setRole);
  const signIn = useUi((s) => s.signIn);
  const nav = useNavigate();
  const go = (r: Role) => {
    setRole(r);
    signIn();
    nav(homes[r]);
  };
  return (
    <Menu
      label={compact ? `${t.demo.label}: ${t.demo.switchRole}` : `${t.demo.label}: ${t.demo[role]} — ${t.demo.switchRole}`}
      header={t.demo.switchRole}
      trigger={
        <button
          type="button"
          className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-primary/60 bg-primary-soft/60 px-3 text-xs font-semibold text-primary-ink hover:bg-primary-soft"
        >
          <Sparkles className="size-3.5" />
          {compact ? t.demo.label : `${t.demo.label}: ${t.demo[role]}`}
        </button>
      }
      items={[
        { key: "t", label: t.demo.teacher, icon: <GraduationCap className="size-4" />, active: role === "teacher", onSelect: () => go("teacher") },
        { key: "s", label: t.demo.student, icon: <Backpack className="size-4" />, active: role === "student", onSelect: () => go("student") },
        { key: "p", label: t.demo.parent, icon: <HeartHandshake className="size-4" />, active: role === "parent", onSelect: () => go("parent") },
        { key: "o", label: t.demo.onboarding, icon: <DoorOpen className="size-4" />, onSelect: () => nav("/welcome") },
        { key: "d", label: t.demo.design, icon: <Palette className="size-4" />, onSelect: () => nav("/design") },
      ]}
    />
  );
}
