import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { RoleArt } from "./RoleArt";
import { Page } from "@/design/motion";
import { useUi } from "@/app/store";
import { t } from "@/i18n";
import { toast } from "@/design/ui/Toast";
import { CLOUD } from "@/data/cloud/config";
import { chooseRole, useSession } from "@/data/cloud/session";
import type { Role } from "@/data/types";

const roles: Role[] = ["teacher", "student", "parent"];
const next: Record<Role, string> = { teacher: "/survey/teacher", student: "/survey/student", parent: "/onboarding/parent" };

export default function RolePage() {
  const nav = useNavigate();
  const setRole = useUi((s) => s.setRole);
  const fixed = useSession((s) => s.role);
  const [busy, setBusy] = useState<Role | null>(null);
  const pick = async (r: Role) => {
    if (CLOUD) {
      // rol bir marta tanlanadi va tokenga yoziladi
      setBusy(r);
      try {
        await chooseRole(r);
      } catch (e) {
        toast.error((e as Error).message);
        return;
      } finally {
        setBusy(null);
      }
    }
    setRole(r);
    nav(next[r]);
  };
  return (
    <AuthShell wide>
      <Page className="pt-6 md:pt-12">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold md:text-3xl">{t.auth.roleTitle}</h1>
          <p className="mt-2 text-muted">{t.auth.roleBody}</p>
        </div>
        <div className="mx-auto mt-8 grid max-w-4xl gap-4 md:grid-cols-3">
          {roles.map((r, i) => (
            <motion.button
              key={r}
              type="button"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06, type: "spring", stiffness: 300, damping: 26 }}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.98 }}
              disabled={!!busy || (CLOUD && !!fixed && fixed !== r)}
              aria-busy={busy === r}
              onClick={() => void pick(r)}
              className="card group flex items-center gap-4 p-5 text-left transition-colors hover:border-primary disabled:opacity-50 md:flex-col md:items-start md:p-6"
            >
              <div className="grid shrink-0 place-items-center rounded-[16px] bg-surface-2 p-3 md:w-full md:py-6">
                <RoleArt role={r} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-semibold">{t.auth.roles[r].title}</h2>
                <p className="mt-1 text-sm text-muted">{t.auth.roles[r].body}</p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-1 md:hidden" />
            </motion.button>
          ))}
        </div>
      </Page>
    </AuthShell>
  );
}
