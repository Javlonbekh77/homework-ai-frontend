import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

/** Matn ichidagi $...$ boʻlaklarini KaTeX bilan chiroyli koʻrsatadi. */
export function MathText({ text, className, highlight }: { text: string; className?: string; highlight?: string[] }) {
  const html = useMemo(() => {
    // bitta oʻtishda almashtiramiz, shunda allaqachon ajratilgan joy qayta buzilmaydi
    const re = highlight?.length ? new RegExp(`(?<![\\d.#])(${[...highlight].sort((a, b) => b.length - a.length).map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\d.])`, "g") : null;
    return text
      .split(/(\$[^$]+\$)/g)
      .map((part) => {
        if (part.startsWith("$") && part.endsWith("$")) {
          let tex = part.slice(1, -1);
          if (re) tex = tex.replace(re, "\\htmlClass{math-hl}{$1}");
          try {
            return katex.renderToString(tex, { throwOnError: false, output: "html", trust: (ctx) => ctx.command === "\\htmlClass" });
          } catch {
            return escapeHtml(part);
          }
        }
        let p = escapeHtml(part);
        if (re) p = p.replace(re, '<mark class="math-hl">$1</mark>');
        return p;
      })
      .join("");
  }, [text, highlight]);
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
