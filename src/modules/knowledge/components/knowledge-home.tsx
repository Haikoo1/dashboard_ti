// Página inicial da Base de Conhecimento: categorias e listas de artigos publicados.
import { BookOpen, FolderTree, PenLine, Plus, Search } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard, SectionEmpty, SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { formatDate, formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { canCreateArticle } from "../domain/rules";
import { getKnowledgeHome, type ArticleCard } from "../queries/home";
import { getRatingIndicators } from "../queries/ratings";
import { canViewRatingStats } from "../domain/rules";
import { RatingIndicatorsPanel } from "./rating-indicators";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { ArticleStatusBadge } from "./status-badge";

export async function KnowledgeHome() {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const [data, indicators] = await Promise.all([
    getKnowledgeHome(db, access.scope),
    canViewRatingStats(access.viewer) ? getRatingIndicators(db, access.scope) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-4">
      <form action="/base-conhecimento/artigos" role="search" className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            name="busca"
            maxLength={100}
            aria-label="Pesquisar artigos"
            placeholder="O que você precisa resolver? ex.: trocar toner, VPN, senha…"
            className="h-11 w-full rounded-lg border border-border-strong bg-surface-2 pr-3 pl-9 text-sm text-text placeholder:text-faint focus:border-gold-line focus:outline-none"
          />
        </div>
        <button type="submit" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-gold px-5 text-xs font-semibold text-bg hover:bg-gold-bright">
          <Search className="size-4" aria-hidden />
          Pesquisar
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs text-muted">
          {data.total === 0 ? (
            "Ainda não há artigos publicados para o seu perfil."
          ) : (
            <>
              <span className="font-medium text-text">{formatNumber(data.total)}</span> {data.total === 1 ? "artigo publicado" : "artigos publicados"} disponíveis
              para o seu perfil.
            </>
          )}
        </p>
        {canCreateArticle(access.viewer) && (
          <Link href="/base-conhecimento/novo" className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
            <Plus className="size-4" aria-hidden />
            Novo artigo
          </Link>
        )}
      </div>

      {data.inProgress.length > 0 && (
        <SectionCard id="kb-andamento" title="Em andamento" subtitle={access.viewer.role === "ADMIN" ? "Rascunhos e artigos aguardando revisão" : "Seus rascunhos e artigos em revisão"}>
          <ul className="divide-y divide-border">
            {data.inProgress.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link href={`/base-conhecimento/artigos/${a.slug}/editar`} className="text-sm font-medium hover:text-gold">
                    <PenLine className="mr-1.5 inline size-3.5 text-gold-dim" aria-hidden />
                    {a.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {a.authorName} · {formatDate(a.updatedAt)}
                  </p>
                </div>
                <ArticleStatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <SectionCard id="kb-categorias" title="Categorias" subtitle="Escolha um assunto">
        {data.categories.length === 0 ? (
          <SectionEmpty icon={<FolderTree className="size-7" strokeWidth={1.6} />} title="Nenhuma categoria ativa" hint="O administrador cadastra as categorias." />
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {data.categories.map((c) => (
              <li key={c.id}>
                <Link href={`/base-conhecimento/artigos?categoria=${c.id}`} className="block rounded-lg border border-border px-3.5 py-3 hover:border-gold-line">
                <p className="text-sm font-medium">{c.name}</p>
                <p className="mt-0.5 text-xs text-faint">{c.articles === 1 ? "1 artigo" : `${formatNumber(c.articles)} artigos`}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {indicators && data.total > 0 && <RatingIndicatorsPanel data={indicators} />}

      {data.total > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.featured.length > 0 && <ArticleList id="kb-destaques" title="Em destaque" items={data.featured} className="lg:col-span-2" />}
          <ArticleList id="kb-recentes" title="Publicados recentemente" items={data.recent} />
          <ArticleList id="kb-consultados" title="Mais consultados" items={data.mostViewed} />
          {data.updated.length > 0 && <ArticleList id="kb-atualizados" title="Atualizados" items={data.updated} />}
        </div>
      )}
    </div>
  );
}

function ArticleList({ id, title, items, className }: { id: string; title: string; items: ArticleCard[]; className?: string }) {
  return (
    <SectionCard id={id} title={title} className={className}>
      {items.length === 0 ? (
        <SectionEmpty icon={<BookOpen className="size-7" strokeWidth={1.6} />} title="Nada por aqui ainda" hint="Os artigos aparecem conforme forem publicados e consultados." />
      ) : (
        <ul className="divide-y divide-border">
          {items.map((a) => (
            <li key={a.id} className="py-2.5 first:pt-0 last:pb-0">
              <Link href={`/base-conhecimento/artigos/${a.slug}`} className="text-sm font-medium hover:text-gold">
                {a.title}
              </Link>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted">{a.summary}</p>
              <p className="mt-1 text-[11px] text-faint">
                {a.categoryName} · {a.typeName} · {formatDate(a.updatedAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

export function KnowledgeHomeSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <SectionSkeleton rows={4} />
      <SectionSkeleton rows={5} />
    </div>
  );
}
