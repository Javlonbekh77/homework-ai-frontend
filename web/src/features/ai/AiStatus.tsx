import { useQuery } from "@tanstack/react-query";
import { Cpu, RefreshCcw, WifiOff } from "lucide-react";
import { aiCheck, aiServerLabel, AiError } from "@/data/api/aiCheck";
import { Button } from "@/design/ui/Button";
import { cn } from "@/design/ui/cn";
import { t } from "@/i18n";

const a = t.ai;

/** Lokal AI (Ollama + Qwen2.5-VL) holati: rasmli tekshiruvlar faqat u ulangan boʻlsa ishlaydi */
export function useAiStatus() {
  return useQuery({ queryKey: ["aiStatus"], queryFn: aiCheck.status, retry: false, refetchInterval: 20_000, staleTime: 10_000 });
}

export function AiStatus({ className }: { className?: string }) {
  const { data, isLoading, refetch, isFetching } = useAiStatus();
  if (isLoading)
    return (
      <div className={cn("flex items-center gap-2 rounded-[14px] bg-surface-2 px-3 py-2 text-sm text-muted", className)} role="status">
        <Cpu className="size-4 animate-pulse" /> {a.checking}
      </div>
    );
  if (data?.ok)
    return (
      <div className={cn("flex items-start gap-2 rounded-[14px] bg-success-soft/50 px-3 py-2 text-sm", className)} role="status">
        <Cpu className="mt-0.5 size-4 shrink-0 text-success-ink" />
        <div className="min-w-0">
          <p className="font-semibold text-success-ink">{a.ok(data.model)}{data.busy && <span className="font-normal text-muted"> · {a.busy}</span>}</p>
          <p className="text-muted">{a.okBody}</p>
        </div>
      </div>
    );
  return (
    <div className={cn("flex flex-wrap items-start gap-2 rounded-[14px] bg-gold-soft/60 px-3 py-2 text-sm", className)} role="alert">
      <WifiOff className="mt-0.5 size-4 shrink-0 text-gold-ink" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gold-ink">{data && !data.ok && data.error ? a.noModel : a.off}</p>
        <p className="text-muted">{a.offBody}</p>
        <p className="mt-0.5 text-xs text-muted">{a.server(aiServerLabel())}</p>
      </div>
      <Button size="sm" variant="ghost" icon={<RefreshCcw className="size-4" />} loading={isFetching} onClick={() => void refetch()}>{a.retry}</Button>
    </div>
  );
}

/** Xatoni oʻqituvchiga tushunarli matnga */
export function aiErrorText(e: unknown): string {
  if (e instanceof AiError) return e.status === 0 ? a.noLink : e.status === 503 ? a.noAi : e.message;
  return e instanceof Error ? e.message : a.failed;
}
