// Monta, no servidor, os dados do formulário de artigo. slug ausente = artigo novo.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate, formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { STATUSES, canChangeStatus, canCreateArticle, canEditArticle, canViewArticle } from "../domain/rules";
import { buildSolutionDraft } from "../domain/tickets";
import { getEquipmentChoices, getArticleEquipmentIds } from "../queries/equipment";
import { getArticleChoices, getArticleForEdit } from "../queries/form";
import { getTicketSolution } from "../queries/tickets";
import { ArticleForm, type ArticleFormValues } from "./article-form";
import { ArticleStatusActions } from "./article-status-actions";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { ArticleStatusBadge } from "./status-badge";

export async function ArticleFormView({ slug, saved, fromPr }: { slug?: string; saved?: boolean; fromPr?: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer } = access;

  const article = slug !== undefined ? await getArticleForEdit(db, slug) : null;
  if (slug !== undefined && (!article || !canViewArticle(viewer, article))) {
    return <PrintersNotice title="Artigo não encontrado" message="Confira o endereço ou volte à Base de Conhecimento." />;
  }
  if (article ? !canEditArticle(viewer, article) : !canCreateArticle(viewer)) {
    return (
      <PrintersNotice
        title={article ? "Edição não permitida" : "Cadastro restrito à equipe de TI"}
        message={
          article
            ? "Você pode editar os próprios rascunhos e artigos em revisão. Em artigo publicado, só o administrador altera o texto."
            : "Técnicos e administradores criam artigos."
        }
      />
    );
  }

  const choices = await getArticleChoices(db, article ?? undefined);
  const equipment = await getEquipmentChoices(db);
  const linked = article ? await getArticleEquipmentIds(db, article.id) : null;
  // Rascunho a partir da solução de um PR (só leitura do PR). Se o PR não serve, o formulário abre em branco.
  const source = !article && fromPr ? await getTicketSolution(db, fromPr.trim().toUpperCase()) : null;
  const draft = source ? { ...buildSolutionDraft({ ...source, closedOn: formatDate(source.closedAt) }), number: source.number, categoryName: source.categoryName } : null;
  const initial: ArticleFormValues = article
    ? {
        id: String(article.id),
        title: article.title,
        summary: article.summary,
        content: article.content,
        keywords: article.keywords ?? "",
        typeId: String(article.typeId),
        categoryId: String(article.categoryId),
        visibility: article.visibility,
        featured: article.featured ? "on" : "",
        printers: linked!.printers.join(","),
        printerModels: linked!.printerModels.join(","),
        tonerModels: linked!.tonerModels.join(","),
        manufacturers: linked!.manufacturers.join(","),
        tickets: article.tickets.map((t) => t.ticket.number).join(", "),
        tags: article.tags.map((t) => t.tag.displayName).sort((a, b) => a.localeCompare(b, "pt-BR")).join(", "),
        expectedUpdatedAt: article.updatedAt.toISOString(),
      }
    : { visibility: "EQUIPE_TI", ...(draft ? draftValues(draft, choices) : {}) };
  const options = article ? STATUSES.filter((to) => canChangeStatus(viewer, article, to)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-base font-semibold">{article ? "Editar artigo" : "Novo artigo"}</h3>
        {article && <ArticleStatusBadge status={article.status} />}
        {article && <span className="text-xs text-faint">Versão {article.currentVersion} · atualizado em {formatDateTime(article.updatedAt)}</span>}
      </div>

      {!article && fromPr && !draft && (
        <p role="alert" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Não foi possível usar o PR {fromPr} como base: ele não existe, não está concluído ou não tem solução registrada. O formulário abriu em branco.
        </p>
      )}
      {draft && (
        <p role="status" className="rounded-lg border border-info/35 bg-info/10 px-3 py-2 text-xs text-muted">
          Rascunho criado a partir da solução do {draft.number}. Só o título, a descrição e a solução foram aproveitados; comentários e observações do PR não entram.
          Revise e retire nomes, e-mails e dados do solicitante antes de publicar.
        </p>
      )}
      {saved && (
        <p role="status" className="rounded-lg border border-success/35 bg-success/10 px-3 py-2 text-xs text-success">
          Artigo salvo.
        </p>
      )}

      {article && options.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="mb-2.5 text-xs text-faint">Status do artigo</p>
          <ArticleStatusActions id={article.id} expectedUpdatedAt={article.updatedAt.toISOString()} options={options} />
        </div>
      )}

      <ArticleForm
        key={initial.expectedUpdatedAt ?? "novo"}
        initial={initial}
        types={choices.types}
        categories={choices.categories}
        tagSuggestions={choices.tagSuggestions}
        equipment={equipment}
        isAdmin={viewer.role === "ADMIN"}
        versioned={article?.publishedAt != null}
      />
    </div>
  );
}

/** Valores iniciais do formulário a partir do rascunho da solução; categoria e tipo só se houver correspondência pelo nome. */
function draftValues(
  draft: { title: string; summary: string; content: string; number: string; categoryName: string },
  choices: { types: { id: number; name: string }[]; categories: { id: number; name: string }[] },
): ArticleFormValues {
  const norm = (s: string) => s.trim().toLowerCase();
  const category = choices.categories.find((c) => norm(c.name) === norm(draft.categoryName));
  const type = choices.types.find((t) => norm(t.name) === "solução de problema");
  return {
    title: draft.title,
    summary: draft.summary,
    content: draft.content,
    tickets: draft.number,
    fromSolution: "1",
    ...(category ? { categoryId: String(category.id) } : {}),
    ...(type ? { typeId: String(type.id) } : {}),
  };
}
