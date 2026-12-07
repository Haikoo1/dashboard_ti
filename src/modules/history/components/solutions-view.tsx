// Aba "Soluções" do Histórico: pesquisa de soluções aplicadas em PRs anteriores.
// As soluções são referência para a equipe; nada é aplicado a outro PR.
import { BookOpen, CircleCheck, FilePlus2, Info, Lightbulb, RotateCcw, SearchX } from "lucide-react";
import Link from "next/link";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate, formatDateTime, formatDuration, formatNumber } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { historyTicketHref } from "../domain/navigation";
import { SOLUTION_EXAMPLES, highlightParts, parseSolutionFilters, solutionFiltersToQuery } from "../domain/solutions";
import { searchSolutions, type SolutionResult } from "../queries/solutions";
import { articleScope, canCreateArticle } from "@/modules/knowledge/domain/rules";
import { getArticlesByTickets } from "@/modules/knowledge/queries/tickets";
import { HistoryAccessDenied, getHistoryAccess } from "./history-access";
import { ExportButtons } from "./export-buttons";
import { SolutionsSearchBar } from "./solutions-search-bar";

type SearchParams = Record<string, string | string[] | undefined>;

export async function SolutionsView({ searchParams }: { searchParams: SearchParams }) {
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getHistoryAccess();
  if (!access.allowed) return <HistoryAccessDenied viewer={access.viewer} />;

  const { filters, ignored } = parseSolutionFilters(searchParams);
  const [result, categories] = await Promise.all([
    searchSolutions(db, filters),
    db.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  // Artigos já criados a partir de cada PR (e o atalho de criar, para quem pode).
  const scope = articleScope(access.viewer);
  const articlesByTicket = scope ? await getArticlesByTickets(db, scope, result.items.map((i) => i.id)) : new Map();
  const canCreate = canCreateArticle(access.viewer);
  const origin = `/historico/solucoes${solutionFiltersToQuery({ ...filters, page: result.page })}`;

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs text-muted">
        <Info className="mt-px size-3.5 shrink-0 text-info" aria-hidden />
        Procure como problemas parecidos foram resolvidos. A pesquisa considera número, título, descrição, categoria e as soluções
        registradas. As soluções são uma referência: avalie cada caso antes de aplicar.
      </p>

      {ignored.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Alguns filtros do endereço eram inválidos e foram ignorados: {ignored.join(", ")}.
        </p>
      )}

      <div className="group space-y-4">
        <SolutionsSearchBar filters={filters} categories={categories} />
        <ExportButtons kind="solucoes" query={solutionFiltersToQuery(filters)} label="Exportar soluções" className="justify-end" />

        {!filters.q && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-faint">Exemplos:</span>
            {SOLUTION_EXAMPLES.map((example) => (
              <Link
                key={example}
                href={`/historico/solucoes${solutionFiltersToQuery({ ...filters, q: example, page: 1 })}`}
                className="rounded-full border border-border-strong px-2.5 py-1 text-muted hover:border-gold-line hover:text-text"
              >
                {example}
              </Link>
            ))}
          </div>
        )}

        <section aria-label="Soluções encontradas" className="space-y-3 transition-opacity group-has-data-pending:opacity-50">
          <h3 className="text-xs text-faint">
            {filters.q ? (
              <>
                <span className="font-medium text-text">{formatNumber(result.total)}</span>{" "}
                {result.total === 1 ? "PR concluído encontrado" : "PRs concluídos encontrados"}, dos mais relevantes para os menos
              </>
            ) : (
              <>
                Soluções mais recentes · <span className="font-medium text-text">{formatNumber(result.total)}</span> PRs concluídos
              </>
            )}
          </h3>

          {result.total === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
              <SearchX className="mx-auto size-8 text-gold-dim" strokeWidth={1.6} aria-hidden />
              <p className="mt-3 text-sm font-medium text-muted">Nenhuma solução encontrada</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-faint">
                {filters.q
                  ? "Use menos palavras ou termos mais gerais (ex.: “impressora” em vez de “impressora do 2º andar”)."
                  : "As soluções aparecem aqui conforme os PRs forem concluídos."}
              </p>
            </div>
          ) : (
            <>
              <ol className="space-y-3">
                {result.items.map((item) => (
                  <SolutionCard key={item.id} item={item} terms={result.terms} origin={origin} articles={articlesByTicket.get(item.id) ?? []} canCreate={canCreate} />
                ))}
              </ol>
              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                <Pagination
                  page={result.page}
                  pageCount={result.pageCount}
                  pageSize={result.pageSize}
                  total={result.total}
                  noun="PRs"
                  href={(page) => `/historico/solucoes${solutionFiltersToQuery({ ...filters, page })}`}
                />
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SolutionCard({
  item,
  terms,
  origin,
  articles,
  canCreate,
}: {
  item: SolutionResult;
  terms: string[];
  origin: string;
  articles: { slug: string; title: string }[];
  canCreate: boolean;
}) {
  const href = historyTicketHref(item.number, origin);
  return (
    <li className="animate-fade-in rounded-xl border border-border bg-surface p-4 transition-colors hover:border-gold-line/60 sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
            <Link href={href} className="font-mono font-medium text-gold hover:underline">
              {item.number}
            </Link>
            <span>{item.categoryName}</span>
            <span aria-hidden>·</span>
            <span>{item.sectorName}</span>
          </p>
          <h4 className="mt-1 text-sm font-semibold break-words text-text">
            <Link href={href} className="hover:text-gold">
              <Highlight text={item.title} terms={terms} />
            </Link>
          </h4>
        </div>
        <p className="shrink-0 text-[11px] text-faint sm:text-right">
          Concluído em {formatDate(item.final.at)}
          <span className="block">Resolvido em {formatDuration(item.resolutionMinutes)}</span>
        </p>
      </div>

      <p className="mt-2 line-clamp-2 text-xs text-muted">
        <Highlight text={item.description} terms={terms} />
      </p>

      <div className="mt-3 rounded-lg border border-success/25 bg-success/6 px-3.5 py-2.5">
        <p className="flex flex-wrap items-center gap-x-2 text-[11px] font-medium text-success">
          <CircleCheck className="size-3.5" aria-hidden />
          Solução aplicada
          <span className="font-normal text-faint">
            por {item.final.actorName}, em {formatDateTime(item.final.at)}
          </span>
        </p>
        <p className="mt-1 text-sm whitespace-pre-wrap text-text">
          <Highlight text={item.final.solution} terms={terms} />
        </p>
        {item.final.notes && (
          <p className="mt-1.5 text-xs whitespace-pre-wrap text-muted">
            <span className="text-faint">Observações: </span>
            <Highlight text={item.final.notes} terms={terms} />
          </p>
        )}
      </div>

      {item.previous.length > 0 && (
        <div className="mt-2 rounded-lg border border-warning/25 bg-warning/6 px-3.5 py-2 text-xs">
          <p className="flex items-center gap-1.5 font-medium text-warning">
            <RotateCcw className="size-3.5" aria-hidden />
            {item.previous.length === 1 ? "Solução anterior que não resolveu (PR reaberto)" : "Soluções anteriores que não resolveram (PR reaberto)"}
          </p>
          <ul className="mt-1 space-y-0.5 text-muted">
            {item.previous.map((p, i) => (
              <li key={i}>
                <Highlight text={p.solution} terms={terms} /> <span className="text-faint">({formatDate(p.at)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {articles.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <BookOpen className="size-3.5 text-gold" aria-hidden />
          Artigo na Base:
          {articles.map((a) => (
            <Link key={a.slug} href={`/base-conhecimento/artigos/${a.slug}`} className="font-medium text-gold hover:underline">
              {a.title}
            </Link>
          ))}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-x-4 gap-y-2">
        {canCreate && (
          <Link href={`/base-conhecimento/novo?pr=${item.number}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-gold hover:underline">
            <FilePlus2 className="size-3.5" aria-hidden />
            Criar artigo a partir da solução
          </Link>
        )}
        <Link href={href} className="inline-flex items-center gap-1.5 text-xs font-medium text-gold hover:underline">
          <Lightbulb className="size-3.5" aria-hidden />
          Ver o histórico completo
        </Link>
      </div>
    </li>
  );
}

/** Texto com os termos da pesquisa destacados (sem diferença de acentos e maiúsculas). */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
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
