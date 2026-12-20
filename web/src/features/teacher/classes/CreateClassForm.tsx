import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Copy, Send } from "lucide-react";
import QRCode from "qrcode";
import { Input, Select } from "@/design/ui/Field";
import { Button } from "@/design/ui/Button";
import { toast } from "@/design/ui/Toast";
import { celebrate } from "@/design/confetti";
import { api } from "@/data/api";
import type { SchoolClass, Subject } from "@/data/types";
import { t } from "@/i18n";

const f = t.classForm;

export function inviteLink(code: string) {
  return `${window.location.origin}/join/${code}`;
}

export function ClassInvite({ cls }: { cls: SchoolClass }) {
  const [svg, setSvg] = useState("");
  const link = inviteLink(cls.join_code);
  useEffect(() => {
    void QRCode.toString(link, { type: "svg", margin: 1, color: { dark: "#2A1C13", light: "#FFFFFF" } }).then(setSvg);
  }, [link]);
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center text-center">
      <div className="rounded-[20px] border border-border bg-white p-3 shadow-soft">
        <div role="img" aria-label={f.qrAlt(cls.name)} className="size-48 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      <p className="mt-4 text-sm text-muted">{f.code}</p>
      <p className="font-display text-2xl font-bold tracking-widest">{cls.join_code}</p>
      <div className="mt-4 w-full rounded-[14px] bg-surface-2 px-4 py-3 text-left">
        <p className="text-xs text-muted">{f.link}</p>
        <p className="truncate text-sm font-medium">{link}</p>
      </div>
      <div className="mt-4 grid w-full grid-cols-2 gap-2">
        <Button
          variant="secondary"
          icon={<Copy className="size-4" />}
          onClick={() => {
            void navigator.clipboard?.writeText(link).catch(() => undefined);
            toast.success(t.common.copied);
          }}
        >
          {f.copyLink}
        </Button>
        <Button
          className="!bg-[#2AABEE] !text-white"
          icon={<Send className="size-4" />}
          onClick={() => window.open(`https://t.me/share/url?url=${encodeURIComponent(link)}`, "_blank", "noopener")}
        >
          {f.shareTg}
        </Button>
      </div>
    </motion.div>
  );
}

export function CreateClassForm({ onCreated }: { onCreated?: (c: SchoolClass) => void }) {
  const [name, setName] = useState("");
  const [subject, setSubject] = useState<Subject>("Matematika");
  const [grade, setGrade] = useState("8");
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<SchoolClass | null>(null);

  if (created) return <ClassInvite cls={created} />;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        const c = await api.createClass({ name: name.trim(), subject, grade: Number(grade) });
        setLoading(false);
        setCreated(c);
        celebrate("small");
        toast.success(f.created, { body: f.createdBody });
        onCreated?.(c);
      }}
    >
      <Input label={f.name} placeholder={f.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <Select
          label={f.subject}
          value={subject}
          onChange={(e) => setSubject(e.target.value as Subject)}
          options={(["Matematika", "Fizika", "Ona tili"] as Subject[]).map((s) => ({ value: s, label: s }))}
        />
        <Select label={f.grade} value={grade} onChange={(e) => setGrade(e.target.value)} options={Array.from({ length: 11 }, (_, i) => ({ value: String(i + 1), label: t.common.grade(i + 1) }))} />
      </div>
      <Button type="submit" block size="lg" loading={loading} disabled={!name.trim()}>
        {f.create}
      </Button>
    </form>
  );
}
