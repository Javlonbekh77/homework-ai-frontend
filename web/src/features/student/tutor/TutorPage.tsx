import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { AudioLines, ImagePlus, Lock, MessagesSquare, Plus, SendHorizontal } from "lucide-react";
import { api } from "@/data/api";
import type { ID, TutorMessage, TutorSession } from "@/data/types";
import { useUi } from "@/app/store";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { Skeleton } from "@/design/ui/Skeleton";
import { ErrorState } from "@/design/EmptyState";
import { MathText } from "@/design/Math";
import { Uchqun } from "@/design/Uchqun";
import { CropSvg } from "@/design/Notebook";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { minutesAgo } from "@/features/notifications/NotificationBell";
import { Chalkboard } from "./Chalkboard";
import { VoiceMode } from "./VoiceMode";
import { t } from "@/i18n";

const u = t.tutor;

function SessionList({ sessions, active, onPick, onNew }: { sessions: TutorSession[]; active: ID | null; onPick: (id: ID) => void; onNew: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <Button variant="soft" block icon={<Plus className="size-4" />} onClick={onNew}>{u.newChat}</Button>
      <ul className="mt-3 space-y-1 overflow-y-auto">
        {sessions.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s.id)}
              aria-current={active === s.id ? "true" : undefined}
              className={cn("w-full rounded-[14px] px-3 py-2.5 text-left transition-colors", active === s.id ? "bg-primary-soft" : "hover:bg-surface-2")}
            >
              <p className="truncate text-sm font-semibold">{s.title}</p>
              <p className="text-xs text-muted">{s.topic} · {t.common.ago(minutesAgo(s.updated_at))}</p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bubble({ m }: { m: TutorMessage }) {
  const ai = m.sender === "ai";
  return (
    <motion.li initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className={cn("flex gap-2.5", !ai && "justify-end")}>
      {ai && <span className="mt-auto shrink-0"><Uchqun mood="happy" size={34} animate={false} /></span>}
      <div className={cn("max-w-[85%] md:max-w-[75%]", !ai && "flex flex-col items-end")}>
        {m.image && <div className="mb-1.5 w-56 overflow-hidden rounded-[14px] border border-border"><CropSvg text="3x − 2 = 2x + 1" seed={4} className="h-auto w-full" /></div>}
        <div className={cn("rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed", ai ? "rounded-bl-[6px] bg-surface shadow-soft-sm" : "rounded-br-[6px] bg-primary-fill text-on-primary")}>
          <MathText text={m.text} />
        </div>
        {m.board && <Chalkboard steps={m.board} />}
      </div>
    </motion.li>
  );
}

export default function TutorPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const plan = useUi((s) => s.studentPlan);
  const setPlan = useUi((s) => s.setStudentPlan);
  const { data: sessions, isLoading, isError, refetch } = useQuery({ queryKey: ["tutorSessions"], queryFn: api.getTutorSessions });
  const [active, setActive] = useState<ID | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<TutorMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [image, setImage] = useState(false);
  const [voice, setVoice] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const locked = plan !== "plus";
  const initialQ = useRef(sp.get("q"));

  const session = sessions?.find((s) => s.id === active) ?? null;
  const messages = [...(session?.messages ?? []), ...pending];

  useEffect(() => {
    if (sessions && active === null && !initialQ.current) setActive(sessions[0]?.id ?? null);
  }, [sessions, active]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, typing]);

  const send = async (text: string) => {
    const body = text.trim();
    if (!body || typing || locked) return;
    setDraft("");
    setPending([{ id: `p-${Date.now()}`, sender: "user", text: body, image }]);
    setImage(false);
    setTyping(true);
    const res = await api.sendTutorMessage(active, body);
    await qc.invalidateQueries({ queryKey: ["tutorSessions"] });
    setActive(res.session_id);
    setPending([]);
    setTyping(false);
  };

  // Natija sahifasidan ?q= bilan kelganda savolni avtomatik yuboramiz
  useEffect(() => {
    const q = initialQ.current;
    if (q && sessions && !locked) {
      initialQ.current = null;
      setSp({}, { replace: true });
      setActive(null);
      void send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, locked]);

  const newChat = () => {
    setActive("new");
    setListOpen(false);
  };

  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  return (
    <div className="-mt-2 grid h-[calc(100dvh-11rem)] gap-4 lg:h-[calc(100dvh-7rem)] lg:grid-cols-[280px_1fr]">
      <aside className="hidden rounded-[22px] border border-border bg-surface p-3 lg:block">
        {isLoading || !sessions ? <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div> : <SessionList sessions={sessions} active={active} onPick={setActive} onNew={newChat} />}
      </aside>

      <section className="relative flex min-h-0 flex-col overflow-hidden rounded-[22px] border border-border bg-surface-2/50">
        <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3">
          <Uchqun mood="happy" size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display font-semibold">{u.title}</h1>
            <p className="truncate text-xs text-muted">{session?.title ?? u.subtitle}</p>
          </div>
          <Button size="icon" variant="ghost" className="lg:hidden" aria-label={u.sessions} onClick={() => setListOpen(true)}><MessagesSquare className="size-5" /></Button>
          <Button size="sm" variant="secondary" aria-label={u.voice} icon={<AudioLines className="size-4" />} onClick={() => (locked ? toast.info(u.lockedTitle) : setVoice(true))}>
            <span className="hidden sm:inline">{u.voice}</span>
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6" aria-live="polite">
          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className={cn("h-14", i % 2 ? "ml-auto w-2/3" : "w-3/4")} />)}</div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Uchqun mood="thinking" size={110} />
              <h2 className="mt-3 font-display text-xl font-bold">{u.emptyTitle}</h2>
              <p className="mt-1 max-w-sm text-muted">{u.emptyBody}</p>
              <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
                {u.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void send(s)} disabled={locked} className="min-h-11 rounded-full border border-border bg-surface px-4 text-sm font-medium hover:border-primary hover:text-primary-ink disabled:opacity-50">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="mx-auto max-w-3xl space-y-4">
              {messages.map((m) => <Bubble key={m.id} m={m} />)}
              <AnimatePresence>
                {typing && (
                  <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-end gap-2.5" aria-label={u.typing}>
                    <Uchqun mood="thinking" size={34} animate={false} />
                    <span className="flex gap-1 rounded-[20px] rounded-bl-[6px] bg-surface px-4 py-3.5 shadow-soft-sm">
                      {[0, 1, 2].map((i) => <motion.span key={i} className="size-2 rounded-full bg-muted" animate={{ y: [0, -5, 0] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.15 }} />)}
                    </span>
                  </motion.li>
                )}
              </AnimatePresence>
              <div ref={end} />
            </ul>
          )}
        </div>

        <form
          className="border-t border-border bg-surface p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          {image && <p className="mb-2 text-xs font-semibold text-success-ink">{u.attached}</p>}
          <div className="flex items-end gap-2">
            <Button type="button" size="icon" variant="ghost" aria-label={u.attach} onClick={() => fileRef.current?.click()} disabled={locked}><ImagePlus className="size-5" /></Button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.length && setImage(true)} />
            <textarea
              rows={1}
              value={draft}
              disabled={locked}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(draft);
                }
              }}
              placeholder={u.placeholder}
              aria-label={u.placeholder}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-[14px] border border-border bg-surface-2 px-3.5 py-2.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
            />
            <Button type="submit" size="icon" aria-label={u.send} disabled={!draft.trim() || typing || locked}><SendHorizontal className="size-5" /></Button>
          </div>
        </form>

        {locked && (
          <div className="absolute inset-x-0 bottom-0 top-16 flex items-center justify-center bg-bg/60 p-6 backdrop-blur-[3px]">
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="card max-w-sm p-6 text-center shadow-soft-lg">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary-soft text-primary-ink"><Lock className="size-5" /></span>
              <h2 className="mt-3 font-display text-lg font-bold">{u.lockedTitle}</h2>
              <p className="mt-1 text-sm text-muted">{u.lockedBody}</p>
              <div className="mt-4 flex flex-col gap-2">
                <Button variant="fire" onClick={() => nav("/pricing?for=student&next=/student/tutor")}>{u.unlock}</Button>
                <Button variant="ghost" onClick={() => setPlan("plus")}>{u.demoUnlock}</Button>
              </div>
            </motion.div>
          </div>
        )}
      </section>

      <Dialog open={listOpen} onOpenChange={setListOpen} title={u.sessions} size="sm">
        <div className="pb-4">
          {sessions && <SessionList sessions={sessions} active={active} onPick={(id) => { setActive(id); setListOpen(false); }} onNew={newChat} />}
        </div>
      </Dialog>

      <AnimatePresence>{voice && <VoiceMode onClose={() => setVoice(false)} />}</AnimatePresence>
    </div>
  );
}
