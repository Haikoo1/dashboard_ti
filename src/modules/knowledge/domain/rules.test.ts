import { describe, expect, it } from "vitest";
import {
  allowedTransitions,
  articleScope,
  canArchiveArticle,
  canDecideSuggestion,
  canRestoreVersion,
  canUseReviewQueue,
  canViewHistory,
  canViewSuggestion,
  canCreateArticle,
  canEditArticle,
  canManageTaxonomy,
  canPublishArticle,
  canSubmitForReview,
  canSuggestUpdate,
  canTransition,
  canUseKnowledge,
  canViewArticle,
} from "./rules";

const admin = { id: 1, role: "ADMIN", active: true } as const;
const tech = { id: 2, role: "TECNICO", active: true } as const;
const otherTech = { id: 3, role: "TECNICO", active: true } as const;
const requester = { id: 14, role: "SOLICITANTE", active: true } as const;
const inactiveAdmin = { id: 9, role: "ADMIN", active: false } as const;

const published = (visibility: "TODOS" | "EQUIPE_TI" | "SOMENTE_ADMIN") => ({ status: "PUBLICADO", visibility, authorId: 2 }) as const;

describe("status", () => {
  it("segue o fluxo rascunho, revisão, publicado, arquivado", () => {
    expect(canTransition("RASCUNHO", "EM_REVISAO")).toBe(true);
    expect(canTransition("EM_REVISAO", "PUBLICADO")).toBe(true);
    expect(canTransition("PUBLICADO", "ARQUIVADO")).toBe(true);
    expect(canTransition("PUBLICADO", "RASCUNHO")).toBe(false);
    expect(canTransition("ARQUIVADO", "PUBLICADO")).toBe(false);
    expect(allowedTransitions("ARQUIVADO")).toEqual(["RASCUNHO"]);
  });
});

describe("leitura", () => {
  it("solicitante vê só publicados para todos", () => {
    expect(canViewArticle(requester, published("TODOS"))).toBe(true);
    expect(canViewArticle(requester, published("EQUIPE_TI"))).toBe(false);
    expect(canViewArticle(requester, { status: "RASCUNHO", visibility: "TODOS", authorId: 14 })).toBe(false);
  });

  it("técnico vê publicados da equipe e os próprios rascunhos, não os de outro", () => {
    expect(canViewArticle(tech, published("EQUIPE_TI"))).toBe(true);
    expect(canViewArticle(tech, published("SOMENTE_ADMIN"))).toBe(false);
    expect(canViewArticle(tech, { status: "RASCUNHO", visibility: "TODOS", authorId: 2 })).toBe(true);
    expect(canViewArticle(otherTech, { status: "RASCUNHO", visibility: "TODOS", authorId: 2 })).toBe(false);
    expect(canViewArticle(tech, { status: "ARQUIVADO", visibility: "TODOS", authorId: 3 })).toBe(false);
  });

  it("administrador vê tudo; usuário inativo ou ausente, nada", () => {
    expect(canViewArticle(admin, { status: "RASCUNHO", visibility: "SOMENTE_ADMIN", authorId: 2 })).toBe(true);
    expect(canViewArticle(inactiveAdmin, published("TODOS"))).toBe(false);
    expect(canViewArticle(null, published("TODOS"))).toBe(false);
    expect(canUseKnowledge(null)).toBe(false);
    expect(articleScope(null)).toBeNull();
  });

  it("o escopo das listagens segue as mesmas regras", () => {
    expect(articleScope(admin)).toEqual({ kind: "all" });
    expect(articleScope(tech)).toEqual({ kind: "limited", publishedVisibilities: ["TODOS", "EQUIPE_TI"], ownAuthorId: 2 });
    expect(articleScope(requester)).toEqual({ kind: "limited", publishedVisibilities: ["TODOS"], ownAuthorId: null });
  });
});

describe("escrita", () => {
  it("só a equipe cria; só o administrador publica, arquiva e administra", () => {
    expect(canCreateArticle(tech)).toBe(true);
    expect(canCreateArticle(requester)).toBe(false);
    expect(canPublishArticle(tech)).toBe(false);
    expect(canPublishArticle(admin)).toBe(true);
    expect(canArchiveArticle(tech)).toBe(false);
    expect(canManageTaxonomy(tech)).toBe(false);
    expect(canManageTaxonomy(admin)).toBe(true);
    expect(canManageTaxonomy(inactiveAdmin)).toBe(false);
  });

  it("técnico edita o próprio artigo até publicar; depois só sugere", () => {
    expect(canEditArticle(tech, { status: "RASCUNHO", authorId: 2 })).toBe(true);
    expect(canEditArticle(tech, { status: "EM_REVISAO", authorId: 2 })).toBe(true);
    expect(canEditArticle(tech, { status: "PUBLICADO", authorId: 2 })).toBe(false);
    expect(canEditArticle(otherTech, { status: "RASCUNHO", authorId: 2 })).toBe(false);
    expect(canEditArticle(admin, { status: "PUBLICADO", authorId: 2 })).toBe(true);
    expect(canSuggestUpdate(tech, { status: "PUBLICADO" })).toBe(true);
    expect(canSuggestUpdate(tech, { status: "RASCUNHO" })).toBe(false);
    expect(canSuggestUpdate(requester, { status: "PUBLICADO" })).toBe(false);
    expect(canSuggestUpdate(admin, { status: "PUBLICADO" })).toBe(false);
  });

  it("histórico é da equipe de TI; restaurar e decidir sugestões, do administrador", () => {
    expect(canViewHistory(tech, published("TODOS"))).toBe(true);
    expect(canViewHistory(tech, published("SOMENTE_ADMIN"))).toBe(false);
    expect(canViewHistory(requester, published("TODOS"))).toBe(false);
    expect(canViewHistory(admin, published("SOMENTE_ADMIN"))).toBe(true);
    expect(canRestoreVersion(admin)).toBe(true);
    expect(canRestoreVersion(tech)).toBe(false);
    expect(canDecideSuggestion(admin)).toBe(true);
    expect(canDecideSuggestion(tech)).toBe(false);
    expect(canDecideSuggestion(inactiveAdmin)).toBe(false);
  });

  it("sugestão é vista pelo administrador e por quem a enviou; a fila é da equipe de TI", () => {
    expect(canViewSuggestion(admin, { authorId: 2 })).toBe(true);
    expect(canViewSuggestion(tech, { authorId: 2 })).toBe(true);
    expect(canViewSuggestion(otherTech, { authorId: 2 })).toBe(false);
    expect(canViewSuggestion(requester, { authorId: 14 })).toBe(false);
    expect(canUseReviewQueue(tech)).toBe(true);
    expect(canUseReviewQueue(requester)).toBe(false);
  });

  it("envia para revisão só rascunho do próprio autor (ou do administrador)", () => {
    expect(canSubmitForReview(tech, { status: "RASCUNHO", authorId: 2 })).toBe(true);
    expect(canSubmitForReview(otherTech, { status: "RASCUNHO", authorId: 2 })).toBe(false);
    expect(canSubmitForReview(tech, { status: "EM_REVISAO", authorId: 2 })).toBe(false);
    expect(canSubmitForReview(admin, { status: "RASCUNHO", authorId: 2 })).toBe(true);
  });
});
