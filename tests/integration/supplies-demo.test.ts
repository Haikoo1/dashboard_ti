// O histórico fictício de toners da demonstração precisa ser íntegro e mostrar todos os alertas.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSupplyOverview } from "@/modules/supplies/queries/overview";
import { checkSupplyIntegrity } from "@/modules/supplies/queries/integrity";
import { seedDemoPrinters, seedDemoToners } from "../../prisma/seed-demo-printers";
import { seedDemoSupplyHistory } from "../../prisma/seed-demo-supplies";
import { createTestDb, createTicket, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
const NOW = new Date(Date.UTC(2026, 11, 4, 18));
let installations = 0;

beforeAll(async () => {
  await resetDatabase(db);
  await db.sector.createMany({ data: ["TI", "RH", "Diretoria"].map((name) => ({ name })) });
  const sectorId = (await db.sector.findFirstOrThrow()).id;
  for (const [name, role] of [["ana", "ADMIN"], ["caio", "TECNICO"], ["davi", "TECNICO"], ["bia", "SOLICITANTE"]] as const) {
    await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId } });
  }
  await seedDemoPrinters(db);
  await seedDemoToners(db);
  const priority = await db.priority.create({ data: { name: "Média", level: 2, resolutionSlaMinutes: 1440, responseSlaMinutes: 240, color: "#888888" } });
  const category = await db.category.create({ data: { name: "Impressoras" } });
  const requester = await db.user.findFirstOrThrow({ where: { role: "SOLICITANTE" } });
  await createTicket(db, { number: "PR-2026-0001", openedAt: mar(1, 9), priorityId: priority.id, resolutionSlaMinutes: 1440, categoryId: category.id, requesterId: requester.id, sectorId, events: [] });
  const printer = await db.printer.findFirstOrThrow({ where: { name: "IMP-01" } });
  await db.ticket.update({ where: { number: "PR-2026-0001" }, data: { printerId: printer.id } });
  installations = await seedDemoSupplyHistory(db, NOW);
}, 180_000);
afterAll(() => db.$disconnect());

describe("demonstração de toners", () => {
  it("gera um histórico íntegro, sem datas futuras", async () => {
    expect(installations).toBeGreaterThan(40);
    expect((await checkSupplyIntegrity(db)).problems).toEqual([]);
    expect(await db.stockMovement.count({ where: { createdAt: { gt: NOW } } })).toBe(0);
    expect(await db.supplyInstallation.count({ where: { ticketId: { not: null } } })).toBe(1);
    expect(await db.supplyInstallation.count({ where: { voidedAt: { not: null } } })).toBe(1);
  });

  it("mostra cada tipo de alerta e consumo ao longo do ano", async () => {
    const data = await getSupplyOverview(db, NOW, 365);
    const kinds = new Set(data.alerts.map((a) => a.kind));
    expect([...kinds].sort()).toEqual(["BAIXO", "CONSUMO_ELEVADO", "INATIVO_ASSOCIADO", "MOVIMENTACAO_FREQUENTE", "SEM_ESTOQUE"]);
    expect(data.counts).toMatchObject({ zero: 1, low: 1 });
    expect(data.monthly.filter((m) => m.consumed > 0).length).toBeGreaterThanOrEqual(9);
    expect(data.period.otherExits.length).toBeGreaterThanOrEqual(3);
  });

  it("rodar de novo não duplica", async () => {
    expect(await seedDemoSupplyHistory(db, NOW)).toBe(0);
  });
});
