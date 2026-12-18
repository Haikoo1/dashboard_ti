// O dono do sistema: a única linha de usuários que assina as ações de quem entrou.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getOwner } from "@/modules/people/owner";
import { createTestDb, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

const user = (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE", active = true) =>
  db.user.create({ data: { name, email: `${name.toLowerCase()}@teste.local`, role, active } });

describe("dono do sistema", () => {
  it("com o banco sem usuários, cria um único administrador com o nome do login", async () => {
    const owner = await getOwner(db, "jose");
    expect(owner).toMatchObject({ name: "jose", role: "ADMIN", active: true });
    expect((await getOwner(db, "outro nome"))?.id).toBe(owner?.id);
    expect(await db.user.count()).toBe(1);
  });

  it("pedidos simultâneos no banco vazio não criam dois donos", async () => {
    const owners = await Promise.all(Array.from({ length: 6 }, () => getOwner(db, "jose")));
    expect(new Set(owners.map((o) => o?.id)).size).toBe(1);
    expect(await db.user.count()).toBe(1);
  });

  it("usa o administrador ativo que já existe, ignorando os demais usuários", async () => {
    await user("Tecnico", "TECNICO");
    const admin = await user("Ana", "ADMIN");
    await user("Antigo", "ADMIN", false);
    expect((await getOwner(db, "jose"))?.id).toBe(admin.id);
    expect(await db.user.count()).toBe(3);
  });

  it("com dois administradores ativos usa o mais antigo, para o dono não ficar trancado para fora", async () => {
    const first = await user("Ana", "ADMIN");
    await user("Bia", "ADMIN");
    expect((await getOwner(db, "jose"))?.id).toBe(first.id);
  });

  it("sem administrador ativo, cria a conta do dono sem mexer nos outros usuários", async () => {
    const tech = await user("Tecnico", "TECNICO");
    const owner = await getOwner(db, "jose");
    expect(owner).toMatchObject({ name: "jose", role: "ADMIN", active: true });
    expect(await db.user.findUnique({ where: { id: tech.id } })).toMatchObject({ role: "TECNICO", active: true });
  });

  it("conta do dono desativada ou rebaixada volta a valer, sem duplicar", async () => {
    const first = await getOwner(db, "jose");
    await db.user.update({ where: { id: first!.id }, data: { active: false, role: "TECNICO" } });
    expect(await getOwner(db, "jose")).toMatchObject({ id: first!.id, role: "ADMIN", active: true });
    expect(await db.user.count()).toBe(1);
  });

  it("o cookie antigo de usuário atual não vale mais nada", async () => {
    const admin = await user("Ana", "ADMIN");
    const other = await user("Tecnico", "TECNICO");
    vi.doMock("@/lib/db", () => ({ db }));
    vi.doMock("@/modules/auth/require-login", () => ({ requireLogin: async () => {} }));
    vi.doMock("next/headers", () => ({
      cookies: async () => ({ get: () => ({ name: "usuario_atual", value: String(other.id) }) }),
    }));
    const { getCurrentUser } = await import("@/modules/people/current-user");
    expect((await getCurrentUser())?.id).toBe(admin.id);
  });
});
