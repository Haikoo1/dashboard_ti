// Regras da Base de Conhecimento: rótulos, transições de status e quem pode fazer o quê.
// Sem login real, o papel vem do usuário escolhido no sistema: é controle de perfil,
// não proteção contra quem altera o cookie (limitação documentada no README; Etapa 12).
import type { KbArticleStatus, KbVisibility, UserRole } from "@/generated/prisma/enums";

export const STATUS_LABEL: Record<KbArticleStatus, string> = {
  RASCUNHO: "Rascunho",
  EM_REVISAO: "Em revisão",
  PUBLICADO: "Publicado",
  ARQUIVADO: "Arquivado",
};

export const STATUSES = ["RASCUNHO", "EM_REVISAO", "PUBLICADO", "ARQUIVADO"] as const satisfies readonly KbArticleStatus[];

export const VISIBILITY_LABEL: Record<KbVisibility, string> = {
  TODOS: "Todos os usuários",
  EQUIPE_TI: "Equipe de TI",
  SOMENTE_ADMIN: "Somente administradores",
};

export const VISIBILITIES = ["TODOS", "EQUIPE_TI", "SOMENTE_ADMIN"] as const satisfies readonly KbVisibility[];

/** Para onde cada status pode ir. Arquivado volta como rascunho (nunca é apagado). */
const TRANSITIONS: Record<KbArticleStatus, readonly KbArticleStatus[]> = {
  RASCUNHO: ["EM_REVISAO", "PUBLICADO", "ARQUIVADO"],
  EM_REVISAO: ["RASCUNHO", "PUBLICADO", "ARQUIVADO"],
  PUBLICADO: ["ARQUIVADO"],
  ARQUIVADO: ["RASCUNHO"],
};

export function allowedTransitions(from: KbArticleStatus): readonly KbArticleStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: KbArticleStatus, to: KbArticleStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

type Viewer = { id: number; role: UserRole; active: boolean } | null;
type ArticleAccess = { status: KbArticleStatus; visibility: KbVisibility; authorId: number };

const isAdmin = (viewer: Viewer) => viewer !== null && viewer.active && viewer.role === "ADMIN";
const isStaffViewer = (viewer: Viewer) => viewer !== null && viewer.active && (viewer.role === "ADMIN" || viewer.role === "TECNICO");

/** Qualquer usuário ativo consulta a Base; o que enxerga depende do papel (canViewArticle). */
export function canUseKnowledge(viewer: Viewer): boolean {
  return viewer !== null && viewer.active;
}

/** Artigos em andamento e arquivados: só o administrador e o autor (equipe de TI). */
export function canViewArticle(viewer: Viewer, article: ArticleAccess): boolean {
  if (!canUseKnowledge(viewer) || viewer === null) return false;
  if (isAdmin(viewer)) return true;
  if (article.status !== "PUBLICADO") return isStaffViewer(viewer) && article.authorId === viewer.id;
  if (article.visibility === "TODOS") return true;
  if (article.visibility === "EQUIPE_TI") return isStaffViewer(viewer);
  return false;
}

/** Quem cria artigos: a equipe de TI. */
export const canCreateArticle = (viewer: Viewer) => isStaffViewer(viewer);

/**
 * Administrador edita qualquer artigo. O técnico edita os próprios enquanto são rascunho
 * ou estão em revisão; em artigo publicado ele sugere a atualização (canSuggestUpdate).
 */
export function canEditArticle(viewer: Viewer, article: Pick<ArticleAccess, "status" | "authorId">): boolean {
  if (isAdmin(viewer)) return true;
  if (!isStaffViewer(viewer) || viewer === null) return false;
  return article.authorId === viewer.id && (article.status === "RASCUNHO" || article.status === "EM_REVISAO");
}

/** O técnico sugere a atualização de artigo publicado; o administrador edita direto. */
export function canSuggestUpdate(viewer: Viewer, article: Pick<ArticleAccess, "status">): boolean {
  return isStaffViewer(viewer) && !isAdmin(viewer) && article.status === "PUBLICADO";
}

/** Histórico de versões: equipe de TI que pode ler o artigo (solicitante só vê a versão atual). */
export function canViewHistory(viewer: Viewer, article: ArticleAccess): boolean {
  return isStaffViewer(viewer) && canViewArticle(viewer, article);
}

/** Restaurar versão antiga e decidir sugestões: administrador. */
export const canRestoreVersion = isAdmin;
export const canDecideSuggestion = isAdmin;

/** A sugestão é vista pelo administrador e por quem a enviou. */
export function canViewSuggestion(viewer: Viewer, suggestion: { authorId: number }): boolean {
  return isAdmin(viewer) || (isStaffViewer(viewer) && viewer !== null && suggestion.authorId === viewer.id);
}

/** A fila de revisão existe para a equipe de TI (o técnico vê só o que é dele). */
export const canUseReviewQueue = isStaffViewer;

/** Publicar, arquivar, restaurar versões e administrar categorias, tipos e tags: administrador. */
export const canPublishArticle = isAdmin;
export const canArchiveArticle = isAdmin;
export const canManageTaxonomy = isAdmin;

/** O técnico envia o próprio artigo para revisão; o administrador envia qualquer um. */
export function canSubmitForReview(viewer: Viewer, article: Pick<ArticleAccess, "status" | "authorId">): boolean {
  if (article.status !== "RASCUNHO") return false;
  return isAdmin(viewer) || (isStaffViewer(viewer) && viewer !== null && article.authorId === viewer.id);
}

/**
 * Condição de leitura para listagens: o que o usuário pode ver, no mesmo critério de canViewArticle.
 * Devolve null quando não pode ver nada.
 */
export type ArticleScope =
  | { kind: "all" }
  | { kind: "limited"; publishedVisibilities: KbVisibility[]; ownAuthorId: number | null };

export function articleScope(viewer: Viewer): ArticleScope | null {
  if (!canUseKnowledge(viewer) || viewer === null) return null;
  if (isAdmin(viewer)) return { kind: "all" };
  if (isStaffViewer(viewer)) return { kind: "limited", publishedVisibilities: ["TODOS", "EQUIPE_TI"], ownAuthorId: viewer.id };
  return { kind: "limited", publishedVisibilities: ["TODOS"], ownAuthorId: null };
}

export type KnowledgeErrorCode =
  | "NAO_ENCONTRADO"
  | "SEM_PERMISSAO"
  | "DADOS_INVALIDOS"
  | "DUPLICADO"
  | "CONFLITO"
  | "USUARIO_INVALIDO"
  | "TRANSICAO_INVALIDA";

export class KnowledgeError extends Error {
  constructor(
    readonly code: KnowledgeErrorCode,
    message: string,
    /** Campo do formulário relacionado ao erro, quando houver. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "KnowledgeError";
  }
}

/**
 * Quem pode levar o artigo para o status `to` (além de a transição existir no fluxo):
 * - revisão: o autor ou o administrador, a partir de rascunho;
 * - publicar e arquivar: administrador;
 * - rascunho (recusar revisão ou reabrir): administrador, ou o autor enquanto está em revisão.
 */
export function canChangeStatus(viewer: Viewer, article: Pick<ArticleAccess, "status" | "authorId">, to: KbArticleStatus): boolean {
  if (!canTransition(article.status, to)) return false;
  if (to === "EM_REVISAO") return canSubmitForReview(viewer, article);
  if (to === "PUBLICADO") return canPublishArticle(viewer);
  if (to === "ARQUIVADO") return canArchiveArticle(viewer);
  return canPublishArticle(viewer) || (article.status === "EM_REVISAO" && canEditArticle(viewer, article));
}

/** Quem avalia: quem pode ler o artigo publicado, menos o próprio autor. */
export function canRateArticle(viewer: Viewer, article: ArticleAccess): boolean {
  return viewer !== null && article.status === "PUBLICADO" && article.authorId !== viewer.id && canViewArticle(viewer, article);
}

/** Totais e indicadores de avaliação: equipe de TI. O solicitante só vê o próprio voto. */
export const canViewRatingStats = isStaffViewer;
