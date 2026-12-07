// Índice por títulos (artigos com seções suficientes).
import { ListTree } from "lucide-react";
import { MIN_HEADINGS_FOR_INDEX, type Heading } from "../domain/markdown";

export function ArticleIndex({ headings }: { headings: Heading[] }) {
  if (headings.length < MIN_HEADINGS_FOR_INDEX) return null;
  return (
    <nav aria-label="Neste artigo" className="rounded-xl border border-border bg-surface p-4">
      <p className="mb-2 flex items-center gap-2 text-xs font-medium text-faint">
        <ListTree className="size-3.5" aria-hidden />
        Neste artigo
      </p>
      <ol className="space-y-1.5 text-xs">
        {headings.map((h) => (
          <li key={h.id} className={h.level === 2 ? "" : h.level === 3 ? "pl-3" : "pl-6"}>
            <a href={`#${h.id}`} className="text-muted hover:text-gold">
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
