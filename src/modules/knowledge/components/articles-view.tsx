// Listagem e pesquisa de artigos: resultados por relevância, filtros, paginação e estados vazios.
import { BookOpen, Eye, Info, SearchX } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { highlightParts } from "@/lib/search-text";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate, formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { ARTICLE_EXAMPLES, articleFiltersToQuery, effectiveSort, parseArticleFilters, SORT_LABEL } from "../domain/search";
import { searchArticles, getSearchChoices, type ArticleResult } from "../queries/search";
import { ArticlesSearchBar } from "./articles-search-bar";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { ArticleStatusBadge } from "./status-badge";

type SearchParams = Record<string, string | string[] | undefined>;

export async function ArticlesView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;

  const staff = access.viewer.role !== "SOLICITANTE";
  const { filters, ignored } = parseArticleFilters(searchParams);
  const [result, choices] = await Promise.all([searchArticles(db, access.scope, filters), getSearchChoices(db, access.scope)]);
  const base = (page: number) => `/base-conhecimento/artigos${articleFiltersToQuery({ ...filters, page })}`;
  const searching = Boolean(filters.q);

  return (
    <div className="space-y-4">
      {ignored.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Alguns filtros do endereço eram inválidos e foram ignorados: {ignored.join(", ")}.
        </p>
      )}

      <div className="group space-y-4">
        <ArticlesSearchBar filters={filters} choices={choices} staff={staff} />

        {!searching && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-faint">Exemplos:</span>
            {ARTICLE_EXAMPLES.map((example) => (
              <Link
                key={example}
                href={`/base-conhecimento/artigos${articleFiltersToQuery({ ...filters, q: example, sort: undefined, page: 1 })}`}
                className="rounded-full border border-border-strong px-2.5 py-1 text-muted hover:border-gold-line hover:text-text"
              >
                {example}
              </Link>
            ))}
          </div>
        )}

        <section aria-label="Artigos encontrados" className="space-y-3 transition-opacity group-has-data-pending:opacity-50">
          <h3 className="text-xs text-faint">
            <span className="font-medium text-text">{formatNumber(result.total)}</span> {result.total === 1 ? "artigo encontrado" : "artigos encontrados"} ·{" "}
            {SORT_LABEL[effectiveSort(filters)].toLowerCase()}
          </h3>

          {result.total === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
              <SearchX className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
              <h3 className="mt-3 text-sm font-semibold">{searching ? "Nenhum artigo encontrado" : "Nenhum artigo por aqui"}</h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-faint">
                {searching
                  ? "Tente menos palavras, outro termo ou remova algum filtro. Todos os termos precisam aparecer no artigo."
                  : "Ainda não há artigos com esses filtros disponíveis para o seu perfil."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {result.items.map((article) => (
                <ArticleItem key={article.id} article={article} terms={result.terms} />
              ))}
            </ul>
          )}

          {result.total > 0 && (
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <Pagination page={result.page} pageCount={result.pageCount} pageSize={result.pageSize} total={result.total} href={base} noun="artigos" />
            </div>
          )}
        </section>
      </div>

      <p className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs text-muted">
        <Info className="mt-px size-3.5 shrink-0 text-info" aria-hidden />
        A pesquisa considera título, resumo, texto, categoria, tags e palavras-chave, sem diferença de acento ou maiúsculas.
      </p>
    </div>
  );
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlightParts(text, terms).map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded-sm bg-gold-soft px-0.5 text-gold-bright">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

function ArticleItem({ article, terms }: { article: ArticleResult; terms: string[] }) {
  // Publicado abre a leitura; rascunho e revisão abrem a edição (só quem pode vê-los chega aqui).
  const href = article.status === "PUBLICADO" ? `/base-conhecimento/artigos/${article.slug}` : `/base-conhecimento/artigos/${article.slug}/editar`;
  return (
    <li className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="min-w-0 text-sm font-semibold">
          <Link href={href} className="hover:text-gold">
            <BookOpen className="mr-1.5 inline size-3.5 text-gold-dim" aria-hidden />
            <Highlighted text={article.title} terms={terms} />
          </Link>
        </h4>
        {article.status !== "PUBLICADO" && <ArticleStatusBadge status={article.status} />}
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">
        <Highlighted text={article.summary} terms={terms} />
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-faint">
        <span>{article.categoryName}</span>
        <span>{article.typeName}</span>
        <span>{article.authorName}</span>
        <span>Atualizado em {formatDate(article.updatedAt)}</span>
        {article.viewCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <Eye className="size-3" aria-hidden />
            {formatNumber(article.viewCount)}
          </span>
        )}
      </div>
      {article.tags.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {article.tags.map((tag) => (
            <li key={tag} className="rounded-full border border-border-strong px-2 py-0.5 text-[11px] text-muted">
              {tag}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
