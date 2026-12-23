import { useQuery } from "@tanstack/react-query";
import { Check, Cpu, RefreshCcw } from "lucide-react";
import { aiCheck, AiError } from "@/data/api/aiCheck";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const a = t.ai;

/** Lokal AI (Ollama + Qwen2.5-VL) holati: rasmli tekshiruvlar faqat u ulangan boʻlsa ishlaydi */
export function useAiStatus() {
  return useQuery({ queryKey: ["aiStatus"], queryFn: aiCheck.status, retry: false, refetchInterval: 20_000, staleTime: 10_000 });
}

/** Lokal AI holati — faqat belgi: ulangan (yashil ✓) yoki ulanmagan (bosilsa qayta tekshiradi) */
export function AiStatus({ className }: { className?: string }) {
  return <AiDot className={className ? cn(className, "!w-10") : undefined} />;
}

/** Ixcham holat belgisi: ulangan — yashil ✓, ulanmagan — bosiladigan «qayta ulanish» tugmasi */
export function AiDot({ className }: { className?: string }) {
  const { data, isLoading, refetch, isFetching } = useAiStatus();
  const box = "relative grid size-10 shrink-0 place-items-center rounded-full";
  if (isLoading)
    return (
      <span className={cn(box, "bg-surface-2 text-muted", className)} role="status" aria-label={a.checking} title={a.checking}>
        <Cpu className="size-5 animate-pulse" />
      </span>
    );
  if (data?.ok) {
    const label = a.ok(data.model) + (data.busy ? ` · ${a.busy}` : "");
    return (
      <span className={cn(box, "bg-success-soft text-success-ink", className)} role="status" aria-label={label} title={label}>
        <Cpu className="size-5" />
        <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-success text-white ring-2 ring-bg">
          <Check className="size-3" strokeWidth={3} />
        </span>
      </span>
    );
  }
  const label = `${data && !data.ok && data.error ? a.noModel : a.off} — ${a.retry}`;
  return (
    <button
      type="button"
      onClick={() => void refetch()}
      disabled={isFetching}
      aria-label={label}
      title={label}
      className={cn(box, "bg-gold-soft text-gold-ink ring-gold/40 transition hover:ring-2 disabled:opacity-80", className)}
    >
      <RefreshCcw className={cn("size-5", isFetching && "animate-spin")} />
    </button>
  );
}

/** Xatoni oʻqituvchiga tushunarli matnga */
export function aiErrorText(e: unknown): string {
  if (e instanceof AiError) return e.status === 0 ? a.noLink : e.status === 503 ? a.noAi : e.message;
  return e instanceof Error ? e.message : a.failed;
}
