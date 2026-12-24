import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { TelegramButton } from "./TelegramButton";
import { Button } from "@/design/ui/Button";
import { Input } from "@/design/ui/Field";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { useUi } from "@/app/store";
import { CLOUD, CLOUD_READY, EMULATOR, TELEGRAM_BOT } from "@/data/cloud/config";
import { loginEmail, registerEmail, resetPassword, telegramLogin, useSession } from "@/data/cloud/session";
import { DEMO, enterDemo } from "@/data/demo";
import type { Role } from "@/data/types";
import { t } from "@/i18n";

const a = t.auth;

/** Kirishdan keyin qaytiladigan ichki sahifa (tashqi manzil qabul qilinmaydi) */
function useNext() {
  const next = useSearchParams()[0].get("next") ?? "";
  return /^\/(?![/\\])/.test(next) ? next : null;
}

export default function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const nav = useNavigate();
  const next = useNext();
  const session = useSession();
  const reg = mode === "register";
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (DEMO) return <Navigate to="/" replace />;
  if (CLOUD && session.status === "in" && !busy) return <Navigate to={session.role ? `/${session.role}` : "/role"} replace />;

  const done = (role: Role | null) => {
    const ui = useUi.getState();
    ui.signIn();
    if (role) ui.setRole(role);
    toast.success(a.signedIn);
    nav(role ? (next ?? `/${role}`) : "/role", { replace: true });
  };

  const run = async (job: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (reg) return done(await registerEmail(name, login, password));
      // "@" boʻlmasa — bu demo login
      if (!login.includes("@")) {
        if (!(await enterDemo(login, password))) throw new Error(a.wrong);
        return;
      }
      if (!CLOUD_READY) throw new Error(a.wrong);
      done(await loginEmail(login, password));
    });
  };

  const forgot = () => {
    if (!login.includes("@")) return setError(a.forgotNeedEmail);
    void run(async () => {
      await resetPassword(login);
      toast.success(a.forgotSent);
    });
  };

  const closed = reg && !CLOUD_READY;
  const ok = reg ? name.trim().length >= 2 && login.includes("@") && password.length >= 8 : login.trim().length > 0 && password.length > 0;
  const q = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <AuthShell>
      <Page className="pt-4 md:pt-10">
        <div className="card p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <Uchqun mood="happy" size={84} />
            <h1 className="mt-3 font-display text-2xl font-bold">{reg ? a.registerTitle : a.loginTitle}</h1>
            <p className="mt-1.5 text-muted">{reg ? a.registerBody : a.loginBody}</p>
          </div>

          {closed ? (
            <div className="mt-7 rounded-[14px] bg-gold-soft p-4 text-center text-gold-ink">
              <p className="font-semibold">{a.closed}</p>
              <p className="mt-1 text-sm">{a.closedBody}</p>
            </div>
          ) : (
            <form className="mt-7 space-y-4" onSubmit={submit}>
              {reg && <Input label={a.nameLabel} name="name" autoComplete="name" autoFocus maxLength={60} placeholder={a.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />}
              <Input
                label={reg ? a.emailLabel : a.loginLabel}
                name="username"
                type={reg ? "email" : "text"}
                inputMode="email"
                autoComplete={reg ? "email" : "username"}
                autoCapitalize="none"
                spellCheck={false}
                autoFocus={!reg}
                placeholder={reg ? a.emailPlaceholder : undefined}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
              <div className="relative">
                <Input
                  label={a.passwordLabel}
                  hint={reg ? a.passwordHint : undefined}
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete={reg ? "new-password" : "current-password"}
                  className="[&_input]:pr-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? a.hidePassword : a.showPassword} className="absolute bottom-0.5 right-0.5 grid size-11 place-items-center rounded-[12px] text-muted hover:text-text">
                  {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
              {error && (
                <p role="alert" className="rounded-[12px] bg-ember-soft px-4 py-3 text-sm font-semibold text-ember-ink">
                  {error}
                </p>
              )}
              <Button type="submit" variant="fire" size="lg" block loading={busy} disabled={!ok}>
                {reg ? a.register : a.login}
              </Button>
              {!reg && CLOUD_READY && (
                <button type="button" onClick={forgot} className="mx-auto block min-h-11 px-3 text-sm font-semibold text-primary-ink">
                  {a.forgot}
                </button>
              )}
            </form>
          )}

          {CLOUD_READY && !EMULATOR && TELEGRAM_BOT && (
            <div className="mt-5">
              <p className="mb-3 text-center text-sm text-muted">{a.or}</p>
              <TelegramButton onUser={(u) => void run(async () => done(await telegramLogin(u)))} />
            </div>
          )}

          <p className="mt-5 text-center text-sm text-muted">
            {reg ? a.haveAccount : a.noAccount}{" "}
            <Link to={(reg ? "/login" : "/register") + q} className="inline-flex min-h-11 items-center font-semibold text-primary-ink">
              {reg ? a.login : a.register}
            </Link>
          </p>
          {reg && !closed && <p className="mt-1 text-center text-xs text-muted">{a.terms}</p>}
        </div>
      </Page>
    </AuthShell>
  );
}
