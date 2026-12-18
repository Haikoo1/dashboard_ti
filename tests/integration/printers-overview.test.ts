// Visão geral das impressoras contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { getPrinterOverview } from "@/modules/printers/queries/overview";
import { createTicket } from "@/modules/tickets/service/ticket-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());
beforeEach(() => resetDatabase(db));

const T0 = mar(10, 9);

describe("visão geral", () => {
  it("banco sem impressoras: zeros e listas vazias", async () => {
    expect(await getPrinterOverview(db, T0)).toMatchObject({ total: 0, withTickets: 0, withOpenTickets: 0, attention: [], bySector: [] });
  });

  it("conta status, grupos, chamados vinculados e quem precisa de atenção", async () => {
    const ti = await db.sector.create({ data: { name: "TI" } });
    const fin = await db.sector.create({ data: { name: "Financeiro" } });
    const admin = await db.user.create({ data: { name: "Admin", email: "admin@teste.local", role: "ADMIN", sectorId: ti.id } });
    const critical = await db.priority.create({ data: { name: "Crítica", level: 1, color: "#888888", responseSlaMinutes: 30, resolutionSlaMinutes: 240 } });
    const category = await db.category.create({ data: { name: "Impressoras" } });
    const hp = await createManufacturer(db, admin.id, { name: "HP" });
    const model = await createPrinterModel(db, admin.id, { manufacturerId: hp.id, name: "M404" });
    const printer = (name: string, sectorId: number) => createPrinter(db, admin.id, { name, modelId: model.id, sectorId });
    const a = await printer("IMP-A", ti.id);
    const b = await printer("IMP-B", fin.id);
    const c = await printer("IMP-C", fin.id);
    await changePrinterStatus(db, admin.id, { id: c.id, to: "INATIVA", reason: "Baixa" });
    await createTicket(
      db,
      admin.id,
      { title: "Impressora parada", description: "Não imprime desde cedo.", requesterName: "Admin", sectorId: ti.id, categoryId: category.id, priorityId: critical.id, printerId: a.id },
      { now: T0 },
    );

    const overview = await getPrinterOverview(db, new Date(T0.getTime() + 5 * 3_600_000));
    expect(overview.total).toBe(3);
    expect(overview.byStatus).toEqual({ ATIVA: 2, INATIVA: 1, MANUTENCAO: 0, INDISPONIVEL: 0 });
    expect(overview.bySector.map((g) => [g.name, g.count])).toEqual([["Financeiro", 2], ["TI", 1]]);
    expect(overview.byManufacturer).toEqual([{ id: hp.id, name: "HP", count: 3 }]);
    expect(overview.byModel).toEqual([{ id: model.id, name: "HP M404", count: 3 }]);
    expect(overview.withTickets).toBe(1);
    expect(overview.withOpenTickets).toBe(1);
    expect(overview.attention).toEqual([{ id: a.id, name: "IMP-A", status: "ATIVA", sectorName: "TI", reasons: ["1 PR atrasado", "1 PR crítico em aberto"] }]);
    expect(b.id).toBeGreaterThan(0);
  });
});
