import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { Send, Phone, ArrowLeft } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Button } from "@/design/ui/Button";
import { Input } from "@/design/ui/Field";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { useUi } from "@/app/store";
import { toast } from "@/design/ui/Toast";
import { t } from "@/i18n";
import { CLOUD } from "@/data/cloud/config";
import CloudLogin from "./CloudLogin";

export default function LoginPage() {
  return CLOUD ? <CloudLogin /> : <DemoLogin />;
}

function DemoLogin() {
  const nav = useNavigate();
  const signIn = useUi((s) => s.signIn);
  const [mode, setMode] = useState<"choose" | "phone" | "code">("choose");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState<"tg" | "phone" | null>(null);

  const finish = (kind: "tg" | "phone") => {
    setLoading(kind);
    window.setTimeout(() => {
      signIn();
      toast.success(t.auth.signedIn);
      nav("/role");
    }, 900);
  };

  return (
    <AuthShell>
      <Page className="pt-6 md:pt-14">
        <div className="card p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <Uchqun mood={mode === "code" ? "thinking" : "happy"} size={84} />
            <h1 className="mt-3 font-display text-2xl font-bold">{t.auth.loginTitle}</h1>
            <p className="mt-1.5 text-muted">{t.auth.loginBody}</p>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {mode === "choose" && (
              <motion.div key="c" className="mt-7 space-y-3" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
                <Button
                  block
                  size="lg"
                  loading={loading === "tg"}
                  className="!bg-[#2AABEE] !text-white hover:!brightness-105 dark:!bg-[#2AABEE]"
                  icon={<Send className="size-5" />}
                  onClick={() => finish("tg")}
                >
                  {t.auth.telegram}
                </Button>
                <Button block size="lg" variant="secondary" icon={<Phone className="size-5" />} onClick={() => setMode("phone")}>
                  {t.auth.phone}
                </Button>
              </motion.div>
            )}
            {mode === "phone" && (
              <motion.form
                key="p"
                className="mt-7 space-y-4"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  setMode("code");
                }}
              >
                <Input label={t.auth.phoneLabel} inputMode="tel" autoFocus placeholder={t.auth.phonePlaceholder} value={phone} onChange={(e) => setPhone(e.target.value)} icon={<span className="text-sm font-semibold text-text">+998</span>} className="[&_input]:pl-16" />
                <div className="flex gap-2">
                  <Button variant="ghost" size="icon" aria-label={t.common.back} onClick={() => setMode("choose")}>
                    <ArrowLeft className="size-5" />
                  </Button>
                  <Button type="submit" block disabled={phone.replace(/\D/g, "").length < 9}>
                    {t.auth.sendCode}
                  </Button>
                </div>
              </motion.form>
            )}
            {mode === "code" && (
              <motion.form
                key="k"
                className="mt-7 space-y-4"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  finish("phone");
                }}
              >
                <Input label={t.auth.codeLabel} hint={t.auth.codeHint(`+998 ${phone}`)} inputMode="numeric" autoComplete="one-time-code" maxLength={4} autoFocus placeholder="• • • •" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="[&_input]:text-center [&_input]:font-display [&_input]:text-2xl [&_input]:tracking-[0.5em]" />
                <div className="flex gap-2">
                  <Button variant="ghost" size="icon" aria-label={t.common.back} onClick={() => setMode("phone")}>
                    <ArrowLeft className="size-5" />
                  </Button>
                  <Button type="submit" block loading={loading === "phone"} disabled={code.length < 4}>
                    {t.auth.verify}
                  </Button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
          <p className="mt-6 text-center text-xs text-muted">{t.auth.terms}</p>
        </div>
      </Page>
    </AuthShell>
  );
}
