// Telas do cofre (componentes de servidor) no banco de TESTES, sem navegador: chama o componente, obtém
// a árvore de elementos e confere o que iria para a página. Só dados fictícios.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Recusado: TEST_DATABASE_URL precisa apontar para um banco _test.");
  process.env.DATABASE_URL = url;
  process.env.APP_DATA_MODE = "real";
});

const state = vi.hoisted(() => ({ userId: 0 }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/modules/people/current-user", () => ({
  getCurrentUser: async () => {
    if (!state.userId) return null;
    const { db } = await import("@/lib/db");
    return db.user.findUnique({ where: { id: state.userId } });
  },
}));

import { db } from "@/lib/db";
import { AccessDetailView } from "@/modules/access/components/access-detail-view";
import { AccessFormView } from "@/modules/access/components/access-form-view";
import { AccessHistoryView } from "@/modules/access/components/access-history-view";
import { AccessListView } from "@/modules/access/components/access-list-view";
import { toHref } from "@/modules/access/domain/schemas";
import { createAccess } from "@/modules/access/service/access-service";
import { resetDatabase } from "../helpers/scenario";

afterAll(() => db.$disconnect());

const KEY = Buffer.alloc(32, 31).toString("base64");
const PASSWORD = "Tela-Fict1cia#2026";
const NOTE = "OBSERVACAO-FICTICIA-DA-TELA";

beforeAll(() => {
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

let ids: { admin: number; tech: number; requester: number; category: number };

beforeEach(async () => {
  await resetDatabase(db);
  state.userId = 0;
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Solicitante", "SOLICITANTE"),
    category: (await db.accessCategory.create({ data: { name: "Servidores", sortOrder: 1 } })).id,
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
});

const make = (extra: Record<string, unknown> = {}, secret?: string) =>
  createAccess(db, ids.admin, { name: "Painel do roteador", categoryId: ids.category, ...extra }, { secret });
const consulted = () => db.accessEvent.count({ where: { type: "CONSULTADO" } });

/**
 * O que a tela leva: a árvore de elementos devolvida pelo componente, em texto. Componentes filhos não
 * são executados: aparecem com as props que recebem (por isso se confere o estado delas, não o texto).
 */
async function rendered(view: Promise<unknown>): Promise<string> {
  const seen = new WeakSet<object>();
  return JSON.stringify(await view, (key, value: unknown) => {
    // A paginação recebe uma função que monta o endereço da página: mostra o da página 2.
    if (key === "href" && typeof value === "function") return (value as (page: number) => string)(2);
    if (typeof value === "object" && value !== null) {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  });
}

describe("detalhe", () => {
  it("não leva a senha nem o cifrado; o link vem de toHref; grava a consulta uma vez por vez", async () => {
    const url = "https://painel.exemplo.local:8443/entrar?x=1";
    const a = await make({ url, notes: NOTE }, PASSWORD);
    const cipher = (await db.accessSecret.findUniqueOrThrow({ where: { accessId: a.id }, select: { encrypted: true } })).encrypted;
    state.userId = ids.tech;
    const first = await rendered(AccessDetailView({ id: String(a.id) }));
    const second = await rendered(AccessDetailView({ id: String(a.id) }));
    for (const html of [first, second]) {
      expect(html).not.toContain(PASSWORD);
      expect(html).not.toContain(cipher);
      expect(html).toContain(NOTE);
      expect(html).toContain(JSON.stringify(toHref(url)));
    }
    expect(await consulted()).toBe(1);
  });

  it("endereço que não é seguro não vira link", async () => {
    const a = await make({ url: "10.0.0.5:8080/painel" });
    state.userId = ids.admin;
    const html = await rendered(AccessDetailView({ id: String(a.id) }));
    expect(html).toContain('"href":"http://10.0.0.5:8080/painel"');
    expect(html).not.toMatch(/"href":"(javascript|data|vbscript):/i);
  });

  it("técnico não abre 'Somente administradores': mesma tela de id inexistente, sem consulta gravada", async () => {
    const hidden = await make({ visibility: "SOMENTE_ADMIN", notes: NOTE }, PASSWORD);
    state.userId = ids.tech;
    const forbidden = await rendered(AccessDetailView({ id: String(hidden.id) }));
    const missing = await rendered(AccessDetailView({ id: "999999" }));
    expect(forbidden).toBe(missing);
    expect(forbidden).toContain("Acesso não encontrado");
    expect(forbidden).not.toContain(NOTE);
    expect(await consulted()).toBe(0);
  });

  it("endereço malformado nem chega ao servidor; solicitante e sem usuário veem aviso; nada é gravado", async () => {
    const a = await make();
    state.userId = ids.admin;
    expect(await rendered(AccessDetailView({ id: "abc" }))).toContain("Acesso não encontrado");
    expect(await rendered(AccessDetailView({ id: "0" }))).toContain("Acesso não encontrado");
    state.userId = ids.requester;
    const requesterView = await rendered(AccessDetailView({ id: String(a.id) }));
    expect(requesterView).toContain('"role":"SOLICITANTE"');
    expect(requesterView).not.toContain("Painel do roteador");
    state.userId = 0;
    const anonymousView = await rendered(AccessDetailView({ id: String(a.id) }));
    expect(anonymousView).toContain('"viewer":null');
    expect(anonymousView).not.toContain("Painel do roteador");
    expect(await consulted()).toBe(0);
    expect(await db.accessEvent.count({ where: { type: "ACESSO_NEGADO" } })).toBe(0);
  });

  it("no banco real (sem login confiável) avisa que as senhas estão bloqueadas e não oferece guardar senha", async () => {
    const a = await make({}, PASSWORD);
    state.userId = ids.admin;
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    const html = await rendered(AccessDetailView({ id: String(a.id) }));
    expect(html).toContain('"reason":"REAL_SEM_AUTENTICACAO"');
    expect(html).toContain('"vaultAllowed":false');
    expect(html).not.toContain('"replacing"'); // nenhum botão de guardar ou trocar senha
    expect(html).not.toContain(PASSWORD);
  });
});

describe("lista, edição e histórico", () => {
  it("lista: não leva senha nem observações; técnico não vê o 'Somente administradores'; não grava consulta", async () => {
    await make({ name: "Aberto", notes: NOTE }, PASSWORD);
    await make({ name: "Escondido", visibility: "SOMENTE_ADMIN" });
    state.userId = ids.tech;
    const html = await rendered(AccessListView({ searchParams: {} }));
    expect(html).toContain("Aberto");
    expect(html).not.toContain("Escondido");
    expect(html).not.toContain(NOTE);
    expect(html).not.toContain(PASSWORD);
    expect(await consulted()).toBe(0);
  });

  it("lista: filtro inválido é avisado e ignorado, e os links de página não repetem o filtro", async () => {
    for (let i = 0; i < 30; i++) await make({ name: `Acesso ${String(i).padStart(2, "0")}` });
    state.userId = ids.admin;
    const html = await rendered(AccessListView({ searchParams: { situacao: "APAGADO", pagina: "1" } }));
    expect(html).toContain("foram ignorados");
    expect(html).not.toContain("APAGADO");
    expect(html).toContain('"/acessos?pagina=2"');
  });

  it("edição: só administrador; técnico vê aviso e nenhuma consulta é gravada", async () => {
    const a = await make({ notes: NOTE });
    state.userId = ids.tech;
    const denied = await rendered(AccessFormView({ id: String(a.id) }));
    expect(denied).toContain("Edição restrita a administradores");
    expect(denied).not.toContain(NOTE);
    expect(await consulted()).toBe(0);
    state.userId = ids.admin;
    const form = await rendered(AccessFormView({ id: String(a.id) }));
    expect(form).toContain(NOTE);
    expect(form).toContain('"askSecret":false');
  });

  it("cadastro novo pede senha só quando o ambiente aceita", async () => {
    state.userId = ids.admin;
    expect(await rendered(AccessFormView({}))).toContain('"askSecret":true');
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "");
    expect(await rendered(AccessFormView({}))).toContain('"askSecret":false');
  });

  it("histórico: só administrador; técnico não vê eventos", async () => {
    await make({ name: "Roteador" }, PASSWORD);
    state.userId = ids.tech;
    const denied = await rendered(AccessHistoryView({ searchParams: {} }));
    expect(denied).toContain("Histórico restrito a administradores");
    expect(denied).not.toContain("Roteador");
    state.userId = ids.admin;
    const html = await rendered(AccessHistoryView({ searchParams: {} }));
    expect(html).toContain("Roteador");
    expect(html).not.toContain(PASSWORD);
  });
});
