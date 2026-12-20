import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { QrCode, CheckCircle2 } from "lucide-react";
import { AuthShell } from "./AuthShell";
import { Button } from "@/design/ui/Button";
import { Input } from "@/design/ui/Field";
import { Uchqun } from "@/design/Uchqun";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { celebrate } from "@/design/confetti";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

export default function JoinClassPage() {
  const { code: fromLink } = useParams();
  const nav = useNavigate();
  const ui = useUi();
  const [code, setCode] = useState(fromLink ?? "");
  const [stage, setStage] = useState<"input" | "loading" | "found">(fromLink ? "found" : "input");
  const o = t.onboarding;

  const finish = () => {
    celebrate("small");
    toast.success(o.joined);
    ui.setRole("student");
    ui.signIn();
    nav("/student");
  };

  return (
    <AuthShell>
      <Page className="pt-6 md:pt-12">
        <div className="card p-6 md:p-8">
          <div className="flex flex-col items-center text-center">
            <Uchqun mood={stage === "found" ? "victory" : "happy"} size={88} />
            <h1 className="mt-3 font-display text-2xl font-bold">{o.joinTitle}</h1>
            <p className="mt-1.5 text-muted">{o.joinBody}</p>
          </div>
          {stage !== "found" ? (
            <form
              className="mt-6 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                setStage("loading");
                window.setTimeout(() => setStage("found"), 800);
              }}
            >
              <Input label={o.codeLabel} placeholder={o.codePlaceholder} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="[&_input]:text-center [&_input]:font-display [&_input]:text-xl [&_input]:tracking-widest" />
              <Button type="submit" block size="lg" loading={stage === "loading"} disabled={code.trim().length < 4}>
                {o.join}
              </Button>
              <Button block variant="secondary" icon={<QrCode className="size-5" />} onClick={() => { setCode("8B-M9XQ"); setStage("loading"); window.setTimeout(() => setStage("found"), 900); }}>
                {o.scanQr}
              </Button>
            </form>
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 space-y-4">
              <div className="flex items-center gap-3 rounded-[16px] bg-success-soft p-4 text-success-ink">
                <CheckCircle2 className="size-6 shrink-0" />
                <p className="font-semibold">{o.found("8-B", "Dilnoza Karimova")}</p>
              </div>
              <Button block size="lg" variant="fire" onClick={finish}>
                {o.join}
              </Button>
            </motion.div>
          )}
          <Button block variant="ghost" className="mt-3" onClick={() => { ui.setRole("student"); ui.signIn(); nav("/student"); }}>
            {o.later}
          </Button>
        </div>
      </Page>
    </AuthShell>
  );
}
