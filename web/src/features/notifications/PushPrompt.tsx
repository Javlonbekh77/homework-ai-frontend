import { useState } from "react";
import { BellRing } from "lucide-react";
import { Dialog } from "@/design/ui/Dialog";
import { Button } from "@/design/ui/Button";
import { Uchqun } from "@/design/Uchqun";
import { toast } from "@/design/ui/Toast";
import { useUi } from "@/app/store";
import { t } from "@/i18n";

/** Push-ruxsat soʻrovi (mock): brauzer ruxsatini chaqirishdan oldin tushuntiradi */
export function usePushPrompt() {
  const [open, setOpen] = useState(false);
  const setPushPref = useUi((s) => s.setPushPref);
  const allow = async () => {
    setOpen(false);
    try {
      if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    } catch {
      /* brauzer qoʻllamasa — mock rejimda davom etamiz */
    }
    setPushPref("enabled", true);
    toast.success(t.tprofile.pushGranted);
  };
  const node = (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      size="sm"
      title={t.notif.pushTitle}
      footer={
        <>
          <Button variant="ghost" onClick={() => setOpen(false)}>{t.notif.pushLater}</Button>
          <Button icon={<BellRing className="size-4" />} onClick={allow}>{t.notif.pushAllow}</Button>
        </>
      }
    >
      <div className="flex items-start gap-4 pb-4">
        <Uchqun mood="happy" size={64} />
        <p className="text-[15px] text-muted">{t.notif.pushBody}</p>
      </div>
    </Dialog>
  );
  return { ask: () => setOpen(true), node };
}
