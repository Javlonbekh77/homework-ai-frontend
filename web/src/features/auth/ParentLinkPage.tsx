import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthShell } from "./AuthShell";
import { RoleArt } from "./RoleArt";
import { Button } from "@/design/ui/Button";
import { Input } from "@/design/ui/Field";
import { Page } from "@/design/motion";
import { toast } from "@/design/ui/Toast";
import { api } from "@/data/api";
import { useUi } from "@/app/store";
import { t } from "@/i18n";
import { CLOUD } from "@/data/cloud/config";

export default function ParentLinkPage() {
  const nav = useNavigate();
  const ui = useUi();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const o = t.onboarding;
  const go = () => {
    ui.setRole("parent");
    if (!CLOUD) ui.signIn();
    nav("/parent");
  };
  return (
    <AuthShell>
      <Page className="pt-6 md:pt-12">
        <form
          className="card p-6 md:p-8"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            try {
              await api.linkChild(code);
            } catch (err) {
              toast.error((err as Error).message);
              return;
            } finally {
              setLoading(false);
            }
            toast.success(o.connected);
            go();
          }}
        >
          <div className="flex flex-col items-center text-center">
            <div className="rounded-[20px] bg-surface-2 px-6 py-4"><RoleArt role="parent" /></div>
            <h1 className="mt-4 font-display text-2xl font-bold">{o.parentTitle}</h1>
            <p className="mt-1.5 text-muted">{o.parentBody}</p>
          </div>
          <Input className="mt-6 [&_input]:text-center [&_input]:font-display [&_input]:text-xl [&_input]:tracking-[0.4em]" label={o.parentCode} autoCapitalize="characters" maxLength={9} placeholder="K7MX-42PQ" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} />
          <Button type="submit" block size="lg" className="mt-4" loading={loading} disabled={code.replace(/-/g, "").length < 8}>
            {o.connect}
          </Button>
          <Button block variant="ghost" className="mt-2" onClick={go}>
            {o.later}
          </Button>
        </form>
      </Page>
    </AuthShell>
  );
}
