import { describe, expect, it } from "vitest";
import {
  allowedTransitions,
  articleScope,
  canArchiveArticle,
  canRestoreVersion,
  canViewHistory,
  canCreateArticle,
  canEditArticle,
  canManageTaxonomy,
  canPublishArticle,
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
  it("rascunho publica direto (sem fila de revisão); artigo antigo em revisão ainda sai", () => {
    expect(canTransition("RASCUNHO", "EM_REVISAO")).toBe(false);
    expect(canTransition("RASCUNHO", "PUBLICADO")).toBe(true);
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

  it("técnico edita o próprio artigo até publicar", () => {
    expect(canEditArticle(tech, { status: "RASCUNHO", authorId: 2 })).toBe(true);
    expect(canEditArticle(tech, { status: "EM_REVISAO", authorId: 2 })).toBe(true);
    expect(canEditArticle(tech, { status: "PUBLICADO", authorId: 2 })).toBe(false);
    expect(canEditArticle(otherTech, { status: "RASCUNHO", authorId: 2 })).toBe(false);
    expect(canEditArticle(admin, { status: "PUBLICADO", authorId: 2 })).toBe(true);
  });

  it("histórico é da equipe de TI; restaurar versão, do administrador", () => {
    expect(canViewHistory(tech, published("TODOS"))).toBe(true);
    expect(canViewHistory(tech, published("SOMENTE_ADMIN"))).toBe(false);
    expect(canViewHistory(requester, published("TODOS"))).toBe(false);
    expect(canViewHistory(admin, published("SOMENTE_ADMIN"))).toBe(true);
    expect(canRestoreVersion(admin)).toBe(true);
    expect(canRestoreVersion(tech)).toBe(false);
  });


});
