import { useRef } from "react";
import { Download } from "lucide-react";
import { Dialog } from "@/design/ui/Dialog";
import { Button } from "@/design/ui/Button";
import { toast } from "@/design/ui/Toast";
import { t } from "@/i18n";

/** Javob blanki: misol raqamlari bosilgan, har katakka bitta raqam, burchaklarda 4 ta belgi */
export function BlankDialog({ open, onOpenChange, numbers, title }: { open: boolean; onOpenChange: (v: boolean) => void; numbers: string[]; title: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const rows = numbers.length || 6;
  const h = 120 + rows * 64 + 40;
  const download = () => {
    if (!ref.current) return;
    const blob = new Blob([new XMLSerializer().serializeToString(ref.current)], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "SmartCheck-blank.svg";
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(t.wizard.blankReady);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t.wizard.blank}
      description={t.wizard.blankBody}
      footer={<Button icon={<Download className="size-4" />} onClick={download}>{t.wizard.blankDownload}</Button>}
    >
      <div className="mb-4 overflow-hidden rounded-[14px] border border-border bg-white">
        <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 595 ${h}`} className="h-auto w-full" role="img" aria-label={t.wizard.blank}>
          <rect width="595" height={h} fill="#fff" />
          {[
            [20, 20],
            [555, 20],
            [20, h - 40],
            [555, h - 40],
          ].map(([x, y], i) => (
            <rect key={i} x={x} y={y} width="20" height="20" fill="#111" />
          ))}
          <text x="60" y="52" fontFamily="Arial" fontWeight="700" fontSize="18" fill="#111">{title}</text>
          <text x="60" y="80" fontFamily="Arial" fontSize="12" fill="#555">Ism familiya: ______________________   Sinf: ______</text>
          {Array.from({ length: rows }).map((_, i) => (
            <g key={i} transform={`translate(60 ${110 + i * 64})`}>
              <text x="0" y="30" fontFamily="Arial" fontWeight="700" fontSize="16" fill="#111">{numbers[i] ?? i + 1}.</text>
              {Array.from({ length: 10 }).map((__, k) => (
                <rect key={k} x={60 + k * 40} y="6" width="34" height="40" rx="3" fill="none" stroke="#999" strokeWidth="1.2" />
              ))}
            </g>
          ))}
        </svg>
      </div>
    </Dialog>
  );
}
