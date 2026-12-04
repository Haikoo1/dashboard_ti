// Indicadores e alertas calculados das movimentações reais, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { createPrinter } from "@/modules/printers/service/printer-service";
import { getPrinterConsumption, getSupplyOverview } from "@/modules/supplies/queries/overview";
import { getSupplyInstallations } from "@/modules/supplies/queries/installations";
import { addTonerCompatibility } from "@/modules/supplies/service/compatibility-service";
import { installSupply, voidInstallation } from "@/modules/supplies/service/installation-service";
import { registerMovement, reverseMovement } from "@/modules/supplies/service/movement-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const NOW = mar(20, 15);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
let ids: { admin: number; tech: number; rh: number; hp: number; printer: number; black: number; spare: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = (await db.sector.create({ data: { name: "TI" } })).id;
  const rh = (await db.sector.create({ data: { name: "RH" } })).id;
  const person = async (name: string, role: "ADMIN" | "TECNICO") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: ti } })).id;
  const admin = await person("ana", "ADMIN");
  const tech = await person("caio", "TECNICO");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const model = (await createPrinterModel(db, admin, { manufacturerId: hp, name: "M404" })).id;
  const printer = (await createPrinter(db, admin, { name: "IMP-01", modelId: model, sectorId: rh }, { now: daysAgo(200) })).id;
  const supply = async (code: string) => (await createSupply(db, admin, { manufacturerId: hp, code, color: "PRETO" })).id;
  const black = await supply("A1");
  const spare = await supply("A1X");
  await addTonerCompatibility(db, admin, { printerModelId: model, tonerModelId: black });
  await addTonerCompatibility(db, admin, { printerModelId: model, tonerModelId: spare });
  ids = { admin, tech, rh, hp, printer, black, spare };
});

const buy = (supplyId: number, quantity: number, at = daysAgo(150)) => registerMovement(db, ids.tech, { supplyId, type: "ENTRADA_COMPRA", quantity }, { now: at });
type Input = Parameters<typeof installSupply>[2];
const install = (at: Date, extra: Partial<Input> = {}) => installSupply(db, ids.tech, { printerId: ids.printer, supplyId: ids.black, quantity: 1, ...extra }, { now: at });
const overview = (days: 30 | 90 | 365 = 90) => getSupplyOverview(db, NOW, days);

describe("consumo", () => {
  it("conta instalações; devolvida ao estoque e anulada não são consumo", async () => {
    await buy(ids.black, 10);
    await buy(ids.spare, 5);
    const first = await install(daysAgo(10), { quantity: 2 });
    await install(daysAgo(5), { supplyId: ids.spare, replacedId: first.id, removalReason: "OUTRO", removalDestination: "DEVOLVIDO_ESTOQUE", removalNotes: "não era necessário" });
    const wrong = await install(daysAgo(3), { quantity: 3 });
    await voidInstallation(db, ids.admin, { installationId: wrong.id, reason: "lançamento errado" }, { now: daysAgo(2) });

    const data = await overview();
    expect(data.counts).toMatchObject({ consumed30: 1, installations30: 2 });
    expect(data.period.consumed).toBe(1);
    expect(data.period.bySupply).toEqual([{ id: ids.spare, name: expect.stringContaining("A1X"), quantity: 1 }]);
    expect(data.period.bySector).toEqual([{ id: ids.rh, name: "RH", quantity: 1 }]);
    expect(data.period.byPrinter).toEqual([{ id: ids.printer, name: "IMP-01", quantity: 1 }]);
  });

  it("saídas que não são instalação aparecem à parte; estornadas somem", async () => {
    await buy(ids.black, 10, daysAgo(15));
    await registerMovement(db, ids.tech, { supplyId: ids.black, type: "SAIDA_TRANSFERENCIA", quantity: 2, destination: "filial", reason: "remessa" }, { now: daysAgo(8) });
    await registerMovement(db, ids.tech, { supplyId: ids.black, type: "DESCARTE", quantity: 1, discardReason: "DANIFICADO", reason: "caixa amassada" }, { now: daysAgo(7) });
    const mistake = await buy(ids.black, 4, daysAgo(6));
    await reverseMovement(db, ids.admin, { movementId: mistake.id, reason: "nota repetida" }, { now: daysAgo(6) });

    const data = await overview();
    expect(data.period.consumed).toBe(0);
    expect(data.period.otherExits).toEqual([
      { type: "SAIDA_TRANSFERENCIA", quantity: 2 },
      { type: "DESCARTE", quantity: 1 },
    ]);
    expect(data.monthly).toHaveLength(12);
    expect(data.monthly.at(-1)).toMatchObject({ month: "2026-03", entries: 10, consumed: 0 });
  });

  it("o período escolhido limita a análise, e o mês segue a data da instalação", async () => {
    await buy(ids.black, 10, daysAgo(150));
    await install(daysAgo(60), { quantity: 2 });
    await install(daysAgo(5));
    expect((await overview(30)).period.consumed).toBe(1);
    expect((await overview(90)).period.consumed).toBe(3);
    const months = Object.fromEntries((await overview()).monthly.map((m) => [m.month, m.consumed]));
    expect(months).toMatchObject({ "2026-01": 2, "2026-03": 1 });
  });
});

describe("situação e alertas", () => {
  it("lista zerado, inativo associado e consumo elevado a partir dos registros", async () => {
    await buy(ids.black, 10);
    await install(daysAgo(60));
    await install(daysAgo(4), { quantity: 4 });
    await updateSupply(db, ids.admin, { id: ids.spare, manufacturerId: ids.hp, code: "A1X", color: "PRETO", active: false });
    const data = await overview();
    expect(data.counts).toMatchObject({ active: 1, units: 5, zero: 0, low: 0 });
    expect(data.alerts.map((a) => [a.supplyId, a.kind])).toEqual([
      [ids.spare, "INATIVO_ASSOCIADO"],
      [ids.black, "CONSUMO_ELEVADO"],
    ]);
    expect(data.alerts[0].supply).toContain("A1X");
  });

});

describe("impressora e modelo", () => {
  it("consumo da impressora em 12 meses e intervalo médio entre trocas", async () => {
    await buy(ids.black, 10, daysAgo(500));
    await install(daysAgo(400));
    await install(daysAgo(40), { quantity: 2 });
    await install(daysAgo(10));
    const wrong = await install(daysAgo(2));
    await voidInstallation(db, ids.admin, { installationId: wrong.id, reason: "lançamento errado" }, { now: daysAgo(1) });
    expect(await getPrinterConsumption(db, ids.printer, NOW)).toEqual([{ id: ids.black, name: "HP A1", quantity: 3, intervalDays: 195 }]);
  });

  it("instalações do modelo: as mais recentes e o total", async () => {
    await buy(ids.black, 10);
    await install(daysAgo(20));
    const last = await install(daysAgo(3));
    const { items, total } = await getSupplyInstallations(db, ids.black, 1);
    expect([total, items.map((i) => i.id)]).toEqual([2, [last.id]]);
  });
});
