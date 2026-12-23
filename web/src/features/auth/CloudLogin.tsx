import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Button } from "@/design/ui/Button";
import { Input } from "@/design/ui/Field";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { useUi } from "@/app/store";
import { EMULATOR, TELEGRAM_BOT } from "@/data/cloud/config";
import { devLogin, telegramLogin, useSession } from "@/data/cloud/session";
import type { Role } from "@/data/types";
import { t } from "@/i18n";

/** Bulut rejimidagi kirish: haqiqiy Telegram (Login Widget) yoki lokal emulyatorda ism bilan. */
export default function CloudLogin() {
  const nav = useNavigate();
  const session = useSession();
  const ui = useUi();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const widget = useRef<HTMLDivElement>(null);

  const done = (role: Role | null) => {
    ui.signIn();
    if (role) ui.setRole(role);
    toast.success(t.auth.signedIn);
    nav(role ? `/${role}` : "/role", { replace: true });
  };

  // Telegram Login Widget: rasmiy skript tugmani chizadi, javob imzosini backend tekshiradi
  useEffect(() => {
    if (EMULATOR || !TELEGRAM_BOT || !widget.current) return;
    const w = window as Window & { onTelegramAuth?: (u: Record<string, string | number>) => void };
    w.onTelegramAuth = (u) => {
      setBusy(true);
      telegramLogin(u)
        .then(done)
        .catch((e: Error) => toast.error(e.message))
        .finally(() => setBusy(false));
    };
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://telegram.org/js/telegram-widget.js?22";
    s.dataset.telegramLogin = TELEGRAM_BOT;
    s.dataset.size = "large";
    s.dataset.radius = "14";
    s.dataset.onauth = "onTelegramAuth(user)";
    s.dataset.requestAccess = "write";
    widget.current.appendChild(s);
    const box = widget.current;
    return () => {
      box.innerHTML = "";
      delete w.onTelegramAuth;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (session.status === "in") return <Navigate to={session.role ? `/${session.role}` : "/role"} replace />;

  return (
    <AuthShell>
      <Page className="pt-6 md:pt-14">
        <div className="card p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <Uchqun mood="happy" size={84} />
            <h1 className="mt-3 font-display text-2xl font-bold">{t.auth.loginTitle}</h1>
            <p className="mt-1.5 text-muted">{EMULATOR ? "Sinov rejimi: ismingizni yozing" : t.auth.loginBody}</p>
          </div>
          {EMULATOR ? (
            <form
              className="mt-7 space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  done(await devLogin(name.trim()));
                } catch (err) {
                  toast.error((err as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Input label="Ism va familiya" autoFocus placeholder="Masalan: Dilnoza Karimova" value={name} onChange={(e) => setName(e.target.value)} />
              <Button type="submit" block size="lg" loading={busy} disabled={name.trim().length < 2} icon={<FlaskConical className="size-5" />}>
                Kirish (emulyator)
              </Button>
            </form>
          ) : TELEGRAM_BOT ? (
            <div className="mt-7 flex min-h-14 flex-col items-center gap-3">
              <div ref={widget} aria-busy={busy} />
              {busy && <p className="text-sm text-muted">Tekshirilmoqda…</p>}
            </div>
          ) : (
            <p className="mt-7 rounded-[14px] bg-gold-soft p-4 text-sm text-gold-ink">Telegram kirish hali sozlanmagan (VITE_TELEGRAM_BOT).</p>
          )}
          <p className="mt-6 text-center text-xs text-muted">{t.auth.terms}</p>
        </div>
      </Page>
    </AuthShell>
  );
}
