// Página de leitura do artigo.
import { Calendar, FileClock, History, MessageSquarePlus, Pencil, ShieldCheck, Tag, UserRound } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard } from "@/modules/dashboard/components/section-card";
import { formatDate, formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { extractHeadings, parseMarkdown } from "../domain/markdown";
import { VISIBILITY_LABEL, canEditArticle, canRateArticle, canSuggestUpdate, canViewArticle, canViewHistory, canViewRatingStats } from "../domain/rules";
import { articleFiltersToQuery } from "../domain/search";
import { helpfulPercent, totalVotes } from "../domain/ratings";
import { getArticleBySlug, getRelatedArticles } from "../queries/detail";
import { getArticleEquipment } from "../queries/equipment";
import { getArticleRating } from "../queries/ratings";
import { getArticleTickets } from "../queries/tickets";
import { ArticleRating } from "./article-rating";
import { ArticleIndex } from "./article-index";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { MarkdownView } from "./markdown-view";
import { ArticleStatusBadge } from "./status-badge";
import { ViewCounter } from "./view-counter";

const ACTION_CLASS = "inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:text-text";

export async function ArticleDetailView({ slug }: { slug: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer, scope } = access;

  const article = await getArticleBySlug(db, slug);
  if (!article || !canViewArticle(viewer, article)) {
    return (
      <PrintersNotice
        title="Artigo não encontrado"
        message="O artigo não existe ou não está disponível para o seu perfil. Volte à lista e pesquise pelo assunto."
      />
    );
  }

  const staff = viewer.role !== "SOLICITANTE";
  const headings = extractHeadings(parseMarkdown(article.content));
  const related = await getRelatedArticles(db, scope, article);
  const equipment = staff ? await getArticleEquipment(db, article.id) : null;
  const tickets = staff ? await getArticleTickets(db, article.id) : [];
  const rateable = canRateArticle(viewer, article);
  const showStats = article.status === "PUBLICADO" && canViewRatingStats(viewer);
  const rating = rateable || showStats ? await getArticleRating(db, article.id, viewer.id) : null;
  const tags = article.tags.map((t) => t.tag).sort((a, b) => a.displayName.localeCompare(b.displayName, "pt-BR"));

  return (
    <article className="space-y-4">
      {article.status === "PUBLICADO" && <ViewCounter articleId={article.id} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/base-conhecimento/artigos" className="text-xs text-muted hover:text-text">
          ← Voltar aos artigos
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {article.publishedAt && canViewHistory(viewer, article) && (
            <Link href={`/base-conhecimento/artigos/${article.slug}/historico`} className={ACTION_CLASS}>
              <History className="size-3.5" aria-hidden />
              Histórico
            </Link>
          )}
          {canSuggestUpdate(viewer, article) && (
            <Link href={`/base-conhecimento/artigos/${article.slug}/sugerir`} className={ACTION_CLASS}>
              <MessageSquarePlus className="size-3.5" aria-hidden />
              Sugerir atualização
            </Link>
          )}
          {canEditArticle(viewer, article) && (
            <Link href={`/base-conhecimento/artigos/${article.slug}/editar`} className={ACTION_CLASS}>
              <Pencil className="size-3.5" aria-hidden />
              Editar
            </Link>
          )}
        </div>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href={`/base-conhecimento/artigos${articleFiltersToQuery({ categoryId: article.category.id, page: 1 })}`}
            className="rounded-full border border-gold-line bg-gold-soft px-2.5 py-0.5 font-medium text-gold-bright"
          >
            {article.category.name}
          </Link>
          <Link
            href={`/base-conhecimento/artigos${articleFiltersToQuery({ typeId: article.type.id, page: 1 })}`}
            className="rounded-full border border-border-strong px-2.5 py-0.5 text-muted hover:text-text"
          >
            {article.type.name}
          </Link>
          {article.status !== "PUBLICADO" && <ArticleStatusBadge status={article.status} />}
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">{article.title}</h2>
        <p className="max-w-3xl text-sm text-muted">{article.summary}</p>
        <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-faint">
          <Meta icon={<UserRound className="size-3.5" aria-hidden />} label="Autor">
            {article.author.name}
          </Meta>
          <Meta icon={<Calendar className="size-3.5" aria-hidden />} label={article.publishedAt ? "Publicado em" : "Criado em"}>
            {formatDate(article.publishedAt ?? article.createdAt)}
          </Meta>
          <Meta icon={<FileClock className="size-3.5" aria-hidden />} label="Atualizado em">
            <span title={formatDateTime(article.updatedAt)}>{formatDate(article.updatedAt)}</span>
            {article.publishedAt && article.currentVersion > 1 ? ` · versão ${article.currentVersion}` : ""}
          </Meta>
          {staff && (
            <Meta icon={<ShieldCheck className="size-3.5" aria-hidden />} label="Leitura">
              {VISIBILITY_LABEL[article.visibility]}
            </Meta>
          )}
        </dl>
        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
            {tags.map((t) => (
              <li key={t.name}>
                <Link
                  href={`/base-conhecimento/artigos${articleFiltersToQuery({ tag: t.name, page: 1 })}`}
                  className="inline-flex items-center gap-1 rounded-full border border-border-strong px-2 py-0.5 text-[11px] text-muted hover:border-gold-line hover:text-text"
                >
                  <Tag className="size-3" aria-hidden />
                  {t.displayName}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-6">
          <MarkdownView source={article.content} />
          {rating && (
            <div className="mt-6 space-y-3 border-t border-border pt-4">
              {rateable && <ArticleRating articleId={article.id} mine={rating.mine} />}
              {showStats && (
                <p className="text-[11px] text-faint">
                  Avaliações: {totalVotes(rating) === 0 ? "nenhuma ainda" : `${rating.helpful} útil · ${rating.notHelpful} não útil (${helpfulPercent(rating)}% útil)`}
                </p>
              )}
            </div>
          )}
        </div>
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
          <ArticleIndex headings={headings} />
          {equipment && (equipment.printers.length > 0 || equipment.printerModels.length > 0 || equipment.tonerModels.length > 0 || equipment.manufacturers.length > 0) && (
            <SectionCard id="kb-equipamentos" title="Equipamentos relacionados">
              <div className="space-y-2.5 text-xs">
                <EquipmentLine label="Impressoras" items={equipment.printers.map((p) => ({ key: p.id, name: p.name, href: `/impressoras/${p.id}` }))} />
                <EquipmentLine label="Modelos" items={equipment.printerModels.map((m) => ({ key: m.id, name: m.name }))} />
                <EquipmentLine label="Toners" items={equipment.tonerModels.map((t) => ({ key: t.id, name: t.name, href: `/toners/modelos/${t.id}` }))} />
                <EquipmentLine label="Fabricantes" items={equipment.manufacturers.map((m) => ({ key: m.id, name: m.name }))} />
              </div>
            </SectionCard>
          )}
          {tickets.length > 0 && (
            <SectionCard id="kb-prs" title="PRs relacionados">
              <ul className="divide-y divide-border">
                {tickets.map((t) => (
                  <li key={t.number} className="py-2 first:pt-0 last:pb-0">
                    <Link href={`/prs/${t.number}`} className="font-mono text-xs font-medium text-gold hover:underline">
                      {t.number}
                    </Link>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-faint">
                      {t.title}
                      {t.origin === "SOLUCAO" ? " · base do artigo" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
          {related.length > 0 && (
            <SectionCard id="kb-relacionados" title="Relacionados">
              <ul className="divide-y divide-border">
                {related.map((r) => (
                  <li key={r.slug} className="py-2 first:pt-0 last:pb-0">
                    <Link href={`/base-conhecimento/artigos/${r.slug}`} className="text-xs font-medium hover:text-gold">
                      {r.title}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-faint">{r.categoryName}</p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </aside>
      </div>
    </article>
  );
}

function EquipmentLine({ label, items }: { label: string; items: { key: number; name: string; href?: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-[11px] text-faint">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <li key={i.key}>
            {i.href ? (
              <Link href={i.href} className="rounded-full border border-border-strong px-2 py-0.5 text-muted hover:border-gold-line hover:text-text">
                {i.name}
              </Link>
            ) : (
              <span className="rounded-full border border-border-strong px-2 py-0.5 text-muted">{i.name}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Meta({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="flex items-center gap-1.5">
        {icon}
        <span>{label}</span>
      </dt>
      <dd className="text-muted">{children}</dd>
    </div>
  );
}
