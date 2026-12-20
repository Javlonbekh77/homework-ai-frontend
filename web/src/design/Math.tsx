import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

/** Matn ichidagi $...$ boʻlaklarini KaTeX bilan chiroyli koʻrsatadi. */
export function MathText({ text, className, highlight }: { text: string; className?: string; highlight?: string[] }) {
  const html = useMemo(() => {
    return text
      .split(/(\$[^$]+\$)/g)
      .map((part) => {
        if (part.startsWith("$") && part.endsWith("$")) {
          let tex = part.slice(1, -1);
          if (highlight?.length) {
            for (const h of highlight) {
              tex = tex.replace(new RegExp(`(?<![\\d.])${h.replace(".", "\\.")}(?![\\d.])`, "g"), `\\colorbox{#FFE4CF}{$${h}$}`.replace(/\$/g, ""));
            }
          }
          try {
            return katex.renderToString(tex, { throwOnError: false, output: "html", trust: false });
          } catch {
            return escapeHtml(part);
          }
        }
        let p = escapeHtml(part);
        if (highlight?.length) {
          for (const h of highlight) p = p.replace(new RegExp(`(?<![\\d.])${h}(?![\\d.])`, "g"), `<mark class="rounded bg-primary-soft px-0.5 text-primary-ink">${h}</mark>`);
        }
        return p;
      })
      .join("");
  }, [text, highlight]);
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
