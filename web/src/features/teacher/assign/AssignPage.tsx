import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { BookOpenCheck, ClipboardCheck, FileCheck2, Mic } from "lucide-react";
import { Page } from "@/design/motion";
import { Badge } from "@/design/ui/Badge";
import { cn } from "@/design/ui/cn";
import type { HomeworkKind, TopicId } from "@/data/types";
import { PageHeader } from "../shared/bits";
import { HomeworkFlow } from "./HomeworkFlow";
import { CheckFlow } from "./CheckFlow";
import { useWizard } from "./wizardStore";
import { t } from "@/i18n";

const w = t.wizard;
const TYPES: { id: HomeworkKind; icon: typeof BookOpenCheck; tone: string; soon?: boolean }[] = [
  { id: "homework", icon: BookOpenCheck, tone: "bg-primary-soft text-primary-ink" },
  { id: "test", icon: ClipboardCheck, tone: "bg-info-soft text-info-ink" },
  { id: "control", icon: FileCheck2, tone: "bg-violet-soft text-violet" },
  { id: "dictation", icon: Mic, tone: "bg-surface-2 text-muted", soon: true },
];

export default function AssignPage() {
  const s = useWizard();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();

  // ?type=test|control|homework va ?topic= orqali toʻgʻridan-toʻgʻri ochish
  useEffect(() => {
    const type = sp.get("type") as HomeworkKind | null;
    const topic = sp.get("topic") as TopicId | null;
    if (type && type !== s.kind && type !== "dictation") {
      s.reset(type);
      if (topic) useWizard.getState().set({ topicId: topic });
      setSp({}, { replace: true });
    } else if (topic) {
      s.reset("homework");
      useWizard.getState().set({ topicId: topic });
      setSp({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exit = () => s.reset();

  return (
    <Page>
      <PageHeader title={s.kind ? w.types[s.kind].title : w.title} subtitle={s.kind ? w.types[s.kind].body : w.chooseType} />
      {!s.kind && (
        <div className="grid gap-4 sm:grid-cols-2">
          {TYPES.map((tp, i) => (
            <motion.button
              key={tp.id}
              type="button"
              disabled={tp.soon}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              whileHover={tp.soon ? undefined : { y: -4 }}
              whileTap={tp.soon ? undefined : { scale: 0.98 }}
              // testlar bitta joyda: blankli va oddiy varaqli tekshiruv "Testlar" sahifasida
              onClick={() => (tp.id === "test" ? nav("/teacher/tests") : s.reset(tp.id))}
              className={cn("card relative flex min-h-40 flex-col items-start gap-3 p-6 text-left", tp.soon ? "cursor-not-allowed opacity-60" : "hover:border-border-strong hover:shadow-soft-lg")}
            >
              <span className={cn("grid size-14 place-items-center rounded-[16px]", tp.tone)}><tp.icon className="size-7" /></span>
              <span className="font-display text-xl font-semibold">{w.types[tp.id].title}</span>
              <span className="text-sm text-muted">{w.types[tp.id].body}</span>
              {tp.soon && <Badge className="absolute right-4 top-4">{t.common.soon}</Badge>}
            </motion.button>
          ))}
        </div>
      )}
      {s.kind === "homework" && <HomeworkFlow onExit={exit} />}
      {(s.kind === "test" || s.kind === "control") && <CheckFlow kind={s.kind} onExit={exit} />}
    </Page>
  );
}
