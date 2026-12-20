import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthShell } from "./AuthShell";
import { CreateClassForm } from "@/features/teacher/classes/CreateClassForm";
import { Button } from "@/design/ui/Button";
import { Page } from "@/design/motion";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

export default function OnboardingClassPage() {
  const nav = useNavigate();
  const ui = useUi();
  const [done, setDone] = useState(false);
  const finish = () => {
    ui.setRole("teacher");
    ui.signIn();
    nav("/teacher");
  };
  return (
    <AuthShell>
      <Page className="pt-6 md:pt-12">
        <div className="card p-6 md:p-8">
          <h1 className="font-display text-2xl font-bold">{t.onboarding.classTitle}</h1>
          <p className="mt-1.5 text-muted">{t.onboarding.classBody}</p>
          <div className="mt-6">
            <CreateClassForm onCreated={() => setDone(true)} />
          </div>
          <Button block variant={done ? "fire" : "ghost"} size={done ? "lg" : "md"} className="mt-4" onClick={finish}>
            {done ? t.classForm.toDashboard : t.onboarding.later}
          </Button>
        </div>
      </Page>
    </AuthShell>
  );
}
