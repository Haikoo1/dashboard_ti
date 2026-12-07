// "Base de Conhecimento" na página do PR: artigos vinculados, sugestões enquanto o PR está aberto e,
// para a equipe de TI, o atalho de criar um artigo a partir da solução. Só lê o PR.
import { BookOpen, FilePlus2 } from "lucide-react";
import Link from "next/link";
import type { User } from "@/generated/prisma/client";
import type { TicketStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { canCreateArticle, articleScope } from "../domain/rules";
import { getTicketArticles, getTicketSolution, suggestArticlesForTicket } from "../queries/tickets";
import { ArticleStatusBadge } from "./status-badge";

export async function TicketKnowledge({ ticket, viewer }: { ticket: { id: number; number: string; title: string; status: TicketStatus }; viewer: User | null }) {
  const scope = viewer ? articleScope(viewer) : null;
  if (!viewer || !scope) return null;
  const closed = ticket.status === "CONCLUIDO" || ticket.status === "CANCELADO";
  const linked = await getTicketArticles(db, scope, ticket.id);
  const suggestions = closed ? [] : await suggestArticlesForTicket(db, scope, ticket.title, linked.map((l) => l.slug));
  const canCreate = canCreateArticle(viewer) && ticket.status === "CONCLUIDO" && (await getTicketSolution(db, ticket.number)) !== null;
  if (linked.length === 0 && suggestions.length === 0 && !canCreate) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="size-4 text-gold" aria-hidden />
          Base de Conhecimento
        </h3>
        {canCreate && (
          <Link
            href={`/base-conhecimento/novo?pr=${ticket.number}`}
            className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-text hover:border-gold-line"
          >
            <FilePlus2 className="size-3.5" aria-hidden />
            Criar artigo a partir da solução
          </Link>
        )}
      </header>
      <div className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
        {linked.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-faint">Artigos vinculados a este PR</p>
            <ul className="divide-y divide-border">
              {linked.map((a) => (
                <li key={a.slug} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <Link href={`/base-conhecimento/artigos/${a.slug}`} className="text-sm font-medium hover:text-gold">
                    {a.title}
                  </Link>
                  <span className="text-[11px] text-faint">{a.categoryName}</span>
                  {a.status !== "PUBLICADO" && <ArticleStatusBadge status={a.status as "RASCUNHO" | "EM_REVISAO" | "ARQUIVADO"} />}
                  {a.origin === "SOLUCAO" && <span className="text-[11px] text-faint">criado a partir da solução</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {suggestions.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-faint">Artigos que podem ajudar neste atendimento</p>
            <ul className="divide-y divide-border">
              {suggestions.map((a) => (
                <li key={a.slug} className="py-2 first:pt-0 last:pb-0">
                  <Link href={`/base-conhecimento/artigos/${a.slug}`} className="text-sm font-medium hover:text-gold">
                    {a.title}
                  </Link>
                  <p className="line-clamp-1 text-[11px] text-faint">{a.summary}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
