// A conferência do formato do cifrado ANTES de gravar: se a cifragem devolvesse algo fora do
// padrão, o banco recusaria por CHECK e o erro dele mostraria a linha. Aqui a cifragem é trocada
// por uma que devolve lixo, para provar que o service barra antes e não vaza. Só dados fictícios.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AccessError } from "@/modules/access/domain/rules";
import { createAccess } from "@/modules/access/service/access-service";
import { setAccessSecret } from "@/modules/access/service/secret-service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const MARKER = vi.hoisted(() => "TEXTO-PURO-MARCADOR-NO-CIFRADO");

vi.mock("@/modules/access/domain/crypto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/access/domain/crypto")>()),
  encryptSecret: () => MARKER,
}));

const db = createTestDb();
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.$disconnect();
});
beforeAll(() => vi.stubEnv("ACESSOS_CHAVE_TESTE", Buffer.alloc(32, 9).toString("base64")));

let admin: number;
let category: number;
beforeEach(async () => {
  await resetDatabase(db);
  const ti = await db.sector.create({ data: { name: "TI" } });
  admin = (await db.user.create({ data: { name: "Admin", email: "admin@teste.local", role: "ADMIN", sectorId: ti.id } })).id;
  category = (await db.accessCategory.create({ data: { name: "Servidores" } })).id;
});

it("cifrado fora do padrão é barrado antes do banco, com mensagem fixa, sem log do valor e sem resíduo", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const e = await createAccess(db, admin, { name: "Painel", categoryId: category }, { secret: "Fict1cia#1" }).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(AccessError);
  expect(e).toMatchObject({ code: "FALHA_GRAVACAO", message: "Não foi possível cifrar a senha. Tente de novo." });
  expect(JSON.stringify(log.mock.calls)).not.toContain(MARKER);
  expect(await db.access.count()).toBe(0);
  expect(await db.accessSecret.count()).toBe(0);
  expect(await db.accessEvent.count()).toBe(0);

  const a = await createAccess(db, admin, { name: "Painel", categoryId: category });
  const s = await setAccessSecret(db, admin, { id: a.id, secret: "Fict1cia#1" }).catch((x: unknown) => x);
  // A mensagem prova que foi a conferência prévia (o CHECK do banco também daria FALHA_GRAVACAO, mas com outra mensagem).
  expect(s).toMatchObject({ code: "FALHA_GRAVACAO", message: "Não foi possível cifrar a senha. Tente de novo." });
  expect((s as Error).message).not.toContain(MARKER);
  expect(await db.accessSecret.count()).toBe(0);
  log.mockRestore();
});
