// Testes dos setores e das listas de pessoas contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PeopleError } from "@/modules/people/domain";
import { listActiveUsers, listAvailableTechnicians, listSectors } from "@/modules/people/queries";
import { createSector, updateSector } from "@/modules/people/service";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

async function expectError(promise: Promise<unknown>, code: PeopleError["code"], field?: string) {
  await expect(promise).rejects.toSatisfy(
    (e: unknown) => e instanceof PeopleError && e.code === code && (field === undefined || e.field === field),
  );
}

const user = (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE", active = true) =>
  db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, active } });

describe("setores", () => {
  it("só o administrador ativo altera", async () => {
    const tech = await user("Tiago", "TECNICO");
    const old = await user("Antigo", "ADMIN", false);
    for (const actorId of [tech.id, old.id, 999]) {
      await expectError(createSector(db, actorId, { name: "Financeiro" }), "SEM_PERMISSAO");
    }
    expect(await db.sector.count()).toBe(0);
  });

  it("nome único sem diferenciar maiúsculas; edição e desativação", async () => {
    const admin = await user("Ana", "ADMIN");
    await createSector(db, admin.id, { name: "TI" });
    await expectError(createSector(db, admin.id, { name: " ti " }), "DUPLICADO", "name");
    const fin = await createSector(db, admin.id, { name: "Financeiro" });
    await expectError(updateSector(db, admin.id, { id: fin.id, name: "TI", active: true }), "DUPLICADO");
    const updated = await updateSector(db, admin.id, { id: fin.id, name: "Finanças", active: false });
    expect(updated).toMatchObject({ name: "Finanças", active: false });
    expect((await listSectors(db)).map((s) => [s.name, s.active])).toEqual([["TI", true], ["Finanças", false]]);
  });
});

describe("listas de pessoas", () => {
  it("inativos saem dos seletores; técnicos disponíveis excluem solicitantes", async () => {
    await user("Ana", "ADMIN");
    await user("Bruno", "SOLICITANTE");
    await user("Carla", "TECNICO", false);
    expect((await listActiveUsers(db)).map((u) => u.name)).toEqual(["Ana", "Bruno"]);
    expect((await listAvailableTechnicians(db)).map((u) => u.name)).toEqual(["Ana"]);
  });
});
