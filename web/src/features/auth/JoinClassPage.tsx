import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { api } from "@/data/api";
import { CLOUD } from "@/data/cloud/config";
import { useSession } from "@/data/cloud/session";

export default function JoinClassPage() {
  const { code: fromLink } = useParams();
  const nav = useNavigate();
  const ui = useUi();
  const [code, setCode] = useState(fromLink ?? "");
  const [stage, setStage] = useState<"input" | "loading" | "found">(fromLink ? "loading" : "input");
  const [found, setFound] = useState<{ class_name: string; teacher_name: string } | null>(null);
  const [joining, setJoining] = useState(false);
  const session = useSession();
  const o = t.onboarding;
  const needLogin = CLOUD && session.status === "out";

  const lookup = async (c: string) => {
    setStage("loading");
    try {
      setFound(await api.lookupClass(c.trim()));
      setStage("found");
    } catch (e) {
      setStage("input");
      toast.error((e as Error).message);
    }
  };

  useEffect(() => {
    if (fromLink && session.status !== "loading" && !needLogin) void lookup(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromLink, session.status]);

  const finish = async () => {
    setJoining(true);
    try {
      await api.joinClass(code.trim());
    } catch (e) {
      toast.error((e as Error).message);
      return;
    } finally {
      setJoining(false);
    }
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
          {needLogin ? (
            <div className="mt-6 space-y-3 text-center">
              <p className="text-muted">Sinfga qo'shilish uchun avval tizimga kiring, keyin havolani qayta oching.</p>
              <Link to="/login" className="inline-flex min-h-11 items-center font-semibold text-primary-ink">Kirish</Link>
            </div>
          ) : stage !== "found" ? (
            <form
              className="mt-6 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void lookup(code);
              }}
            >
              <Input label={o.codeLabel} placeholder={o.codePlaceholder} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="[&_input]:text-center [&_input]:font-display [&_input]:text-xl [&_input]:tracking-widest" />
              <Button type="submit" block size="lg" loading={stage === "loading"} disabled={code.trim().length < 4}>
                {o.join}
              </Button>
              {!CLOUD && (
                <Button block variant="secondary" icon={<QrCode className="size-5" />} onClick={() => { setCode("8B-M9XQ"); void lookup("8B-M9XQ"); }}>
                  {o.scanQr}
                </Button>
              )}
            </form>
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 space-y-4">
              <div className="flex items-center gap-3 rounded-[16px] bg-success-soft p-4 text-success-ink">
                <CheckCircle2 className="size-6 shrink-0" />
                <p className="font-semibold">{o.found(found?.class_name ?? "", found?.teacher_name ?? "")}</p>
              </div>
              <Button block size="lg" variant="fire" loading={joining} onClick={() => void finish()}>
                {o.join}
              </Button>
            </motion.div>
          )}
          <Button block variant="ghost" className="mt-3" onClick={() => { ui.setRole("student"); if (!CLOUD) ui.signIn(); nav("/student"); }}>
            {o.later}
          </Button>
        </div>
      </Page>
    </AuthShell>
  );
}
