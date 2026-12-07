// Painel "Artigos relacionados" nas telas de impressora e de toner (somente leitura).
import { BookOpen } from "lucide-react";
import Link from "next/link";
import type { EquipmentArticle } from "../queries/equipment";

export function RelatedArticles({ articles, emptyHint }: { articles: EquipmentArticle[]; emptyHint: string }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5" aria-label="Artigos da Base de Conhecimento">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <BookOpen className="size-4 text-gold" aria-hidden />
        Base de Conhecimento
      </h3>
      {articles.length === 0 ? (
        <p className="text-xs text-faint">{emptyHint}</p>
      ) : (
        <ul className="divide-y divide-border">
          {articles.map((a) => (
            <li key={a.slug} className="py-2.5 first:pt-0 last:pb-0">
              <Link href={`/base-conhecimento/artigos/${a.slug}`} className="text-sm font-medium hover:text-gold">
                {a.title}
              </Link>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{a.summary}</p>
              <p className="mt-0.5 text-[11px] text-faint">
                {a.categoryName} · {a.reasons.join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
