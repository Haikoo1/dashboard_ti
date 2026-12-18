// Regras da Base de Conhecimento: rótulos, transições de status e quem pode fazer o quê.
// O sistema tem um só dono, que entra pelo login; o papel é só controle de perfil.
import type { KbArticleStatus, KbVisibility, UserRole } from "@/generated/prisma/enums";

export const STATUS_LABEL: Record<KbArticleStatus, string> = {
  RASCUNHO: "Rascunho",
  EM_REVISAO: "Em revisão",
  PUBLICADO: "Publicado",
  ARQUIVADO: "Arquivado",
};

/** Visibilidade: não aparece mais na tela (uso individual); o campo segue no banco e nas consultas. */
export const VISIBILITIES = ["TODOS", "EQUIPE_TI", "SOMENTE_ADMIN"] as const satisfies readonly KbVisibility[];
export const STATUSES = ["RASCUNHO", "EM_REVISAO", "PUBLICADO", "ARQUIVADO"] as const satisfies readonly KbArticleStatus[];

/** Para onde cada status pode ir. Arquivado volta como rascunho (nunca é apagado). */
const TRANSITIONS: Record<KbArticleStatus, readonly KbArticleStatus[]> = {
  RASCUNHO: ["PUBLICADO", "ARQUIVADO"],
  // Sem fila de revisão (uso individual): só artigos antigos ainda estão em revisão; saem direto.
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
 * ou estão em revisão.
 */
export function canEditArticle(viewer: Viewer, article: Pick<ArticleAccess, "status" | "authorId">): boolean {
  if (isAdmin(viewer)) return true;
  if (!isStaffViewer(viewer) || viewer === null) return false;
  return article.authorId === viewer.id && (article.status === "RASCUNHO" || article.status === "EM_REVISAO");
}

/** Histórico de versões: equipe de TI que pode ler o artigo (solicitante só vê a versão atual). */
export function canViewHistory(viewer: Viewer, article: ArticleAccess): boolean {
  return isStaffViewer(viewer) && canViewArticle(viewer, article);
}

/** Restaurar versão antiga: administrador. */
export const canRestoreVersion = isAdmin;

/** Publicar, arquivar, restaurar versões e administrar categorias, tipos e tags: administrador. */
export const canPublishArticle = isAdmin;
export const canArchiveArticle = isAdmin;
export const canManageTaxonomy = isAdmin;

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
 * - publicar e arquivar: administrador;
 * - rascunho (reabrir arquivado ou artigo antigo em revisão): administrador, ou o autor enquanto está em revisão.
 */
export function canChangeStatus(viewer: Viewer, article: Pick<ArticleAccess, "status" | "authorId">, to: KbArticleStatus): boolean {
  if (!canTransition(article.status, to)) return false;
  if (to === "PUBLICADO") return canPublishArticle(viewer);
  if (to === "ARQUIVADO") return canArchiveArticle(viewer);
  return canPublishArticle(viewer) || (article.status === "EM_REVISAO" && canEditArticle(viewer, article));
}

