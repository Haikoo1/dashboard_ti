// Varredura de vazamento do cofre: percorre a vida inteira de um acesso pelas Server Actions (inclusive
// os caminhos de erro) com senhas "iscas" e procura cada uma onde ela não pode estar: respostas,
// saída do processo (console e stdout/stderr), TODAS as tabelas do banco de testes e as telas.
// A única resposta que pode trazer a senha é a de quem pediu para ver e tinha permissão.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Recusado: TEST_DATABASE_URL precisa apontar para um banco _test.");
  process.env.DATABASE_URL = url;
  process.env.APP_DATA_MODE = "real";
});

const state = vi.hoisted(() => ({ userId: 0, failWith: null as string | null }));
vi.mock("next/cache", () => ({ refresh: () => undefined }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => undefined,
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/modules/people/current-user", () => ({
  getCurrentUser: async () => {
    if (state.failWith) throw new Error(state.failWith);
    if (!state.userId) return null;
    const { db } = await import("@/lib/db");
    return db.user.findUnique({ where: { id: state.userId } });
  },
}));

// A senha do login (confirmação a cada revelação) é simulada: só a senha fictícia abaixo confere.
const LOGIN_PASSWORD = "Login-Fict1cio#2026";
vi.mock("@/modules/auth/reauth", () => ({
  confirmLoginPassword: async (password: string) => (password === "Login-Fict1cio#2026" ? "ok" : "wrong"),
}));
import { db } from "@/lib/db";
import {
  changeAccessStatusAction,
  clearSecretAction,
  copySecretAction,
  revealSecretAction,
  saveAccessAction,
  saveAccessCategoryAction,
  setSecretAction,
} from "@/modules/access/actions";
import { AccessCategoriesView } from "@/modules/access/components/access-categories-view";
import { AccessDetailView } from "@/modules/access/components/access-detail-view";
import { AccessFormView } from "@/modules/access/components/access-form-view";
import { AccessHistoryView } from "@/modules/access/components/access-history-view";
import { AccessListView } from "@/modules/access/components/access-list-view";
import { resetDatabase } from "../helpers/scenario";

const KEY = Buffer.alloc(32, 41).toString("base64");
const WRONG_KEY = Buffer.alloc(32, 42).toString("base64");

/** Senhas-isca: cada caminho usa a sua, para o teste dizer qual vazou. */
const BAIT = {
  create: "Isca-Criacao#Qz81",
  change: "Isca-Troca#Wm27",
  badForm: "Isca-FormInvalido#Lp55",
  tooLong: `Isca-Longa#${"x".repeat(5000)}`,
  denied: "Isca-SemPermissao#Td93",
  crash: "Isca-ErroInesperado#Hk40",
};
/** Pedaço reconhecível de cada isca (a longa é enorme: basta o começo). */
const NEEDLES = [...Object.values(BAIT).map((v) => v.slice(0, 24)), LOGIN_PASSWORD];
const ENCODED = NEEDLES.flatMap((n) => [Buffer.from(n).toString("base64").slice(0, 20), Buffer.from(n).toString("hex"), encodeURIComponent(n)]);

const output: string[] = [];
const responses: unknown[] = [];
/** Respostas em que a senha DEVE estar (quem pediu para ver e podia). */
const revealed: unknown[] = [];
let accessId = 0;
let ids: { admin: number; tech: number; requester: number; category: number };
const ciphers: string[] = [];

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const current = () => db.access.findUniqueOrThrow({ where: { id: accessId } });
const keepCipher = async () => {
  const row = await db.accessSecret.findUnique({ where: { accessId }, select: { encrypted: true } });
  if (row) ciphers.push(row.encrypted);
};

beforeAll(async () => {
  await resetDatabase(db);
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);
  const ti = await db.sector.create({ data: { name: "TI" } });
  const user = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") =>
    (await db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, sectorId: ti.id } })).id;
  ids = {
    admin: await user("Admin", "ADMIN"),
    tech: await user("Tecnico", "TECNICO"),
    requester: await user("Solicitante", "SOLICITANTE"),
    category: (await db.accessCategory.create({ data: { name: "Servidores", sortOrder: 1 } })).id,
  };

  // Tudo o que o processo escrever durante o roteiro é guardado.
  for (const method of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      output.push(args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack}` : JSON.stringify(a))).join(" "));
    });
  }
  for (const stream of [process.stdout, process.stderr]) {
    const original = stream.write.bind(stream);
    vi.spyOn(stream, "write").mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
      output.push(String(chunk));
      return (original as (...a: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof stream.write);
  }

  // --- Roteiro -------------------------------------------------------------
  state.userId = ids.admin;
  const base = { name: "Painel principal", categoryId: String(ids.category) };
  // formulário inválido com senha preenchida
  responses.push(await saveAccessAction(null, form({ ...base, name: "", secret: BAIT.badForm })));
  responses.push(await saveAccessAction(null, form({ ...base, categoryId: "999999", secret: BAIT.badForm })));
  responses.push(await saveAccessAction(null, form({ ...base, url: "https://x.local/?token=1", secret: BAIT.badForm })));
  // cadastro com senha (termina em redirect)
  await saveAccessAction(null, form({ ...base, secret: BAIT.create })).catch((e: Error) => responses.push(e.message));
  accessId = (await db.access.findFirstOrThrow()).id;
  await keepCipher();

  state.userId = ids.tech;
  revealed.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await copySecretAction(accessId));
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.denied })));
  state.userId = ids.requester;
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await saveAccessAction(null, form({ ...base, name: "Outro", secret: BAIT.denied })));
  state.userId = 0;
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.denied })));

  state.userId = ids.admin;
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.tooLong })));
  responses.push(await setSecretAction(null, form({ id: "999999", secret: BAIT.change })));
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.change })));
  await keepCipher();
  revealed.push(await revealSecretAction(accessId, LOGIN_PASSWORD));

  // chave errada: o cofre não abre e nada do conteúdo aparece
  vi.stubEnv("ACESSOS_CHAVE_TESTE", WRONG_KEY);
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await copySecretAction(accessId));
  // chave ausente
  vi.stubEnv("ACESSOS_CHAVE_TESTE", "");
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.denied })));
  vi.stubEnv("ACESSOS_CHAVE_TESTE", KEY);

  // erro inesperado com a senha dentro da mensagem do erro
  state.failWith = `falha qualquer ${BAIT.crash}`;
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.crash })));
  responses.push(await saveAccessAction(null, form({ ...base, name: "Outro", secret: BAIT.crash })));
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  state.failWith = null;

  // editar, arquivar, tentar revelar arquivado, reativar, apagar a senha
  responses.push(await saveAccessCategoryAction(null, form({ name: "Rede", senha: BAIT.denied })));
  await saveAccessAction(null, form({ ...base, id: String(accessId), name: "Painel renomeado", expectedUpdatedAt: (await current()).updatedAt.toISOString() })).catch((e: Error) =>
    responses.push(e.message),
  );
  responses.push(await changeAccessStatusAction(null, form({ id: String(accessId), to: "ARQUIVADO", expectedUpdatedAt: (await current()).updatedAt.toISOString() })));
  responses.push(await revealSecretAction(accessId, LOGIN_PASSWORD));
  responses.push(await setSecretAction(null, form({ id: String(accessId), secret: BAIT.denied })));
  responses.push(await changeAccessStatusAction(null, form({ id: String(accessId), to: "ATIVO", expectedUpdatedAt: (await current()).updatedAt.toISOString() })));
}, 60_000);

afterAll(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

const expectClean = (text: string, where: string) => {
  for (const needle of [...NEEDLES, ...ENCODED]) expect(text.includes(needle), `${where} contém ${needle}`).toBe(false);
  for (const cipher of ciphers) expect(text.includes(cipher), `${where} contém o cifrado`).toBe(false);
};

describe("varredura de vazamento", () => {
  it("o roteiro realmente guardou, trocou e revelou (senão a varredura não prova nada)", () => {
    expect(ciphers).toHaveLength(2);
    expect(JSON.stringify(revealed[0])).toContain(BAIT.create);
    expect(JSON.stringify(revealed[1])).toContain(BAIT.change);
    expect(responses.length).toBeGreaterThan(20);
    expect(output.length).toBeGreaterThan(0); // os caminhos de falha registram algo
  });

  it("nenhuma resposta (fora a de quem pediu para ver) traz senha ou cifrado", () => {
    expectClean(JSON.stringify(responses), "resposta de ação");
  });

  it("console, stdout e stderr não trazem senha nem cifrado, nem nos caminhos de erro", () => {
    expectClean(output.join("\n"), "saída do processo");
  });

  it("em TODAS as tabelas do banco não há senha em texto puro; o cifrado só existe em acesso_segredos", async () => {
    const tables = await db.$queryRaw<{ name: string }[]>`SELECT tablename::text AS name FROM pg_tables WHERE schemaname = 'public'`;
    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(["acessos", "acesso_segredos", "acesso_eventos", "usuarios"]));
    const current = (await db.accessSecret.findUniqueOrThrow({ where: { accessId }, select: { encrypted: true } })).encrypted;
    for (const { name } of tables) {
      const rows = await db.$queryRawUnsafe<{ row: string }[]>(`SELECT row_to_json(t)::text AS row FROM "${name}" t`);
      const dump = rows.map((r) => r.row).join("\n");
      for (const needle of [...NEEDLES, ...ENCODED]) expect(dump.includes(needle), `tabela ${name} contém ${needle}`).toBe(false);
      expect(dump.includes(current), `cifrado em ${name}`).toBe(name === "acesso_segredos");
    }
  });

  it("nenhuma tela leva senha ou cifrado, para administrador e para técnico", async () => {
    const text = async (view: Promise<unknown>) => {
      const seen = new WeakSet<object>();
      return (
        JSON.stringify(await view, (_key, value: unknown) => {
          if (typeof value === "object" && value !== null) {
            if (seen.has(value)) return undefined;
            seen.add(value);
          }
          return value;
        }) ?? ""
      );
    };
    for (const userId of [ids.admin, ids.tech]) {
      state.userId = userId;
      const screens = [
        await text(AccessListView({ searchParams: {} })),
        await text(AccessDetailView({ id: String(accessId) })),
        await text(AccessFormView({ id: String(accessId) })),
        await text(AccessFormView({})),
        await text(AccessCategoriesView()),
        await text(AccessHistoryView({ searchParams: {} })),
      ];
      expectClean(screens.join("\n"), "tela");
    }
  });

  it("apagar a senha remove o cifrado do banco", async () => {
    state.userId = ids.admin;
    expect((await clearSecretAction(null, form({ id: String(accessId) }))).ok).toBe(true);
    expect(await db.accessSecret.count()).toBe(0);
  });
});
