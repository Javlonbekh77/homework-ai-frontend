import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Split, UserPlus, Users } from "lucide-react";
import { api } from "@/data/api";
import type { ClassDetail, Student } from "@/data/types";
import { Avatar } from "@/design/ui/Avatar";
import { Badge } from "@/design/ui/Badge";
import { Button } from "@/design/ui/Button";
import { Dialog } from "@/design/ui/Dialog";
import { Select, Textarea } from "@/design/ui/Field";
import { toast } from "@/design/ui/Toast";
import { cn } from "@/design/ui/cn";
import { ScorePill } from "../shared/bits";
import { t } from "@/i18n";

const m = t.students;

/** Ismni solishtirish uchun: katta-kichik harf, apostrof va soʻzlar tartibi farq qilmaydi */
const norm = (s: string) => s.toLowerCase().replace(/[ʻʼ‘’'`]/g, "").split(/\s+/).filter(Boolean).sort().join(" ");

export function duplicates(students: Student[]): [Student, Student][] {
  const seen = new Map<string, Student>();
  const out: [Student, Student][] = [];
  for (const s of students) {
    const k = norm(s.full_name);
    const a = seen.get(k);
    if (a) out.push([a, s]);
    else seen.set(k, s);
  }
  return out;
}

function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all(["class", "classes", "classStudents", "student", "dashboard"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function AddStudentsDialog({ classId, open, onOpenChange }: { classId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRefresh();
  const names = text.split(/[\n,;]+/).map((x) => x.trim().replace(/^\d+[.)]\s*/, "").replace(/\s+/g, " ")).filter(Boolean).slice(0, 60);
  const add = async () => {
    setBusy(true);
    try {
      await api.addStudents(classId, names);
      await refresh();
      toast.success(m.added(names.length));
      setText("");
      onOpenChange(false);
    } catch {
      toast.error(m.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="sm" title={m.add} description={m.addBody}
      footer={<Button block icon={<UserPlus className="size-4" />} loading={busy} disabled={!names.length} onClick={() => void add()}>{m.addN(names.length)}</Button>}>
      <Textarea className="pb-3" label={m.names} placeholder={m.namesPh} rows={6} value={text} onChange={(e) => setText(e.target.value)} />
    </Dialog>
  );
}

export function MergeDialog({ classId, students, pair, onClose }: { classId: string; students: Student[]; pair: [string, string] | null; onClose: () => void }) {
  return (
    <Dialog open={!!pair} onOpenChange={(v) => !v && onClose()} size="sm" title={m.merge} description={m.mergeBody}>
      {pair && <MergeForm key={pair.join()} classId={classId} students={students} pair={pair} onClose={onClose} />}
    </Dialog>
  );
}

function MergeForm({ classId, students, pair, onClose }: { classId: string; students: Student[]; pair: [string, string]; onClose: () => void }) {
  const [ids, setIds] = useState(pair);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRefresh();
  const two = ids.map((id) => students.find((s) => s.id === id));
  const [a, b] = two;
  const ready = !!a && !!b && a.id !== b.id;
  // hisobi bor oʻquvchi qoladi: aks holda u oʻz natijalarini koʻrmay qoladi
  const forced = ready && !!a.manual !== !!b.manual ? (a.manual ? b.id : a.id) : null;
  const keep = forced ?? (ids.includes(pick) && pick ? pick : ids[0]);
  const options = [{ value: "", label: m.choose }, ...[...students].sort((x, y) => x.full_name.localeCompare(y.full_name)).map((s) => ({ value: s.id, label: s.full_name }))];

  const merge = async () => {
    const drop = ids.find((x) => x !== keep)!;
    setBusy(true);
    try {
      await api.mergeStudents(classId, keep, drop);
      await refresh();
      onClose();
      toast.success(m.merged, { onUndo: () => void api.splitStudent(classId, drop).then(refresh, () => toast.error(m.failed)) });
    } catch {
      toast.error(m.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 pb-4">
      <div className="grid gap-2 sm:grid-cols-2">
        {([0, 1] as const).map((i) => (
          <Select key={i} aria-label={m.nth(i + 1)} value={ids[i]} onChange={(e) => setIds((p) => (i ? [p[0], e.target.value] : [e.target.value, p[1]]))} options={options} />
        ))}
      </div>
      {ready && (
        <div>
          <p className="mb-2 text-sm font-semibold">{m.whoStays}</p>
          <div className="space-y-2" role="radiogroup" aria-label={m.whoStays}>
            {[a, b].map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={keep === s.id} disabled={!!forced && forced !== s.id} onClick={() => setPick(s.id)}
                className={cn("flex min-h-14 w-full items-center gap-3 rounded-[14px] border-2 px-3 text-left disabled:opacity-60", keep === s.id ? "border-primary bg-primary-soft/40" : "border-border")}>
                <Avatar name={s.full_name} color={s.avatar_color} size={32} />
                <span className="min-w-0 flex-1 truncate font-semibold">{s.full_name}</span>
                {s.manual && <Badge size="sm">{m.noAccount}</Badge>}
                <ScorePill score={s.avg_score} />
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{forced ? m.accountStays : !a.manual && !b.manual ? m.bothAccounts : m.nothingLost}</p>
        </div>
      )}
      <Button block loading={busy} disabled={!ready} icon={<Users className="size-4" />} onClick={() => void merge()}>{m.doMerge}</Button>
    </div>
  );
}

/** Bir xil ismlar haqida eslatma va birlashtirilganlar (ajratish mumkin) */
export function MergeNotices({ detail, onMerge }: { detail: ClassDetail; onMerge: (p: [string, string]) => void }) {
  const dups = useMemo(() => duplicates(detail.students), [detail.students]);
  const [busy, setBusy] = useState("");
  const refresh = useRefresh();
  const nameOf = (id: string) => detail.students.find((s) => s.id === id)?.full_name ?? "";
  return (
    <>
      {dups.map(([a, b]) => (
        <div key={b.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-[14px] bg-gold-soft px-4 py-3">
          <p className="min-w-0 flex-1 text-sm font-semibold text-gold-ink">{m.same(a.full_name)}</p>
          <Button size="sm" onClick={() => onMerge([a.id, b.id])}>{m.doMerge}</Button>
        </div>
      ))}
      {!!detail.merged?.length && (
        <details className="mb-3 rounded-[14px] bg-surface-2 px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-muted">{m.mergedList(detail.merged.length)}</summary>
          <ul className="mt-2 space-y-2">
            {detail.merged.map((x) => (
              <li key={x.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate">{x.name} → {nameOf(x.into)}</span>
                <Button size="sm" variant="ghost" icon={<Split className="size-4" />} loading={busy === x.id}
                  onClick={() => {
                    setBusy(x.id);
                    void api.splitStudent(detail.cls.id, x.id).then(refresh).catch(() => toast.error(m.failed)).finally(() => setBusy(""));
                  }}>{m.split}</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
