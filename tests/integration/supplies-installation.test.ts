// Instalação, substituição e anulação, contra o banco de TESTES.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createManufacturer, createPrinterModel } from "@/modules/printers/service/catalog-service";
import { changePrinterStatus, createPrinter } from "@/modules/printers/service/printer-service";
import { parseInstallationFilters } from "@/modules/supplies/domain/installation-filters";
import { SupplyError } from "@/modules/supplies/domain/rules";
import { getInstallationChoices, listInstallations } from "@/modules/supplies/queries/installations";
import { checkSupplyIntegrity } from "@/modules/supplies/queries/integrity";
import { addTonerCompatibility, updateTonerCompatibility } from "@/modules/supplies/service/compatibility-service";
import { installSupply, voidInstallation } from "@/modules/supplies/service/installation-service";
import { registerMovement, reverseMovement } from "@/modules/supplies/service/movement-service";
import { createSupply, updateSupply } from "@/modules/supplies/service/supply-service";
import { createTestDb, mar, resetDatabase } from "../helpers/scenario";

const db = createTestDb();
afterAll(() => db.$disconnect());

const NOW = mar(20, 15);
let ids: { admin: number; tech: number; user: number; ti: number; rh: number; hp: number; printer: number; other: number; black: number; spare: number; foreign: number; link: number };

beforeEach(async () => {
  await resetDatabase(db);
  const ti = (await db.sector.create({ data: { name: "TI" } })).id;
  const rh = (await db.sector.create({ data: { name: "RH" } })).id;
  const person = async (name: string, role: "ADMIN" | "TECNICO" | "SOLICITANTE") => (await db.user.create({ data: { name, email: `${name}@teste.local`, role, sectorId: ti } })).id;
  const admin = await person("ana", "ADMIN");
  const tech = await person("caio", "TECNICO");
  const user = await person("bia", "SOLICITANTE");
  const hp = (await createManufacturer(db, admin, { name: "HP" })).id;
  const model = (await createPrinterModel(db, admin, { manufacturerId: hp, name: "M404" })).id;
  const printer = (await createPrinter(db, admin, { name: "IMP-01", modelId: model, sectorId: rh }, { now: mar(1, 12) })).id;
  const other = (await createPrinter(db, admin, { name: "IMP-02", modelId: model, sectorId: ti }, { now: mar(1, 12) })).id;
  const supply = async (code: string) => (await createSupply(db, admin, { manufacturerId: hp, code, color: "PRETO" })).id;
  const black = await supply("A1");
  const spare = await supply("A1X");
  const foreign = await supply("Z9");
  const link = (await addTonerCompatibility(db, admin, { printerModelId: model, tonerModelId: black })).id;
  await addTonerCompatibility(db, admin, { printerModelId: model, tonerModelId: spare });
  ids = { admin, tech, user, ti, rh, hp, printer, other, black, spare, foreign, link };
  for (const id of [black, spare, foreign]) await registerMovement(db, tech, { supplyId: id, type: "ENTRADA_COMPRA", quantity: 3 }, { now: mar(1, 13) });
});

type Input = Parameters<typeof installSupply>[2];
const install = (extra: Partial<Input> = {}, actor = ids.tech, now = NOW) => installSupply(db, actor, { printerId: ids.printer, supplyId: ids.black, quantity: 1, ...extra }, { now });
const quantity = async (supplyId = ids.black) => (await db.supplyStock.findUniqueOrThrow({ where: { supplyId } })).quantity;
const get = (id: number) => db.supplyInstallation.findUniqueOrThrow({ where: { id } });
const failsWith = (promise: Promise<unknown>, code: SupplyError["code"], field?: string) =>
  expect(promise).rejects.toSatisfy((e: unknown) => e instanceof SupplyError && e.code === code && (!field || e.field === field));
const intact = async () => expect((await checkSupplyIntegrity(db)).problems).toEqual([]);

describe("instalação", () => {
  it("grava a instalação, a saída ligada a ela e o saldo, com o setor da impressora", async () => {
    const done = await install({ notes: "troca de rotina" });
    expect(done).toMatchObject({ printerId: ids.printer, supplyId: ids.black, sectorId: ids.rh, quantity: 1, technicianId: ids.tech, registeredById: ids.tech, installedAt: NOW, createdAt: NOW, removedAt: null });
    expect(await db.stockMovement.findFirstOrThrow({ where: { installationId: done.id } })).toMatchObject({ type: "SAIDA_INSTALACAO", printerId: ids.printer, sectorId: ids.rh, balanceAfter: 2 });
    expect(await quantity()).toBe(2);
    await intact();
  });

  it("data informada vale para a instalação; a movimentação guarda a hora do registro", async () => {
    const done = await install({ installedOn: "2026-03-10", technicianId: ids.admin });
    expect(done).toMatchObject({ installedAt: new Date("2026-03-10T16:00:00Z") /* meio-dia em Cuiabá */, createdAt: NOW, technicianId: ids.admin });
    expect(await db.stockMovement.findFirstOrThrow({ where: { installationId: done.id } })).toMatchObject({ createdAt: NOW });
  });

  it.each([["2026-03-21"], ["2026-02-17"], ["2026-02-30"]])("recusa a data %s (futura, antiga demais ou inexistente)", async (installedOn) => {
    await failsWith(install({ installedOn }), "DADOS_INVALIDOS", "installedOn");
  });

  it("aceita exatamente 30 dias atrás", async () => {
    await install({ installedOn: "2026-02-18" });
  });

  it("recusa suprimento incompatível ou com compatibilidade desfeita", async () => {
    await failsWith(install({ supplyId: ids.foreign }), "DADOS_INVALIDOS", "supplyId");
    await updateTonerCompatibility(db, ids.admin, { id: ids.link, active: false });
    await failsWith(install(), "DADOS_INVALIDOS", "supplyId");
  });

  it("sem estoque nada é gravado; instalações simultâneas respeitam o saldo", async () => {
    await failsWith(install({ quantity: 4 }), "ESTOQUE_INSUFICIENTE", "quantity");
    expect(await db.supplyInstallation.count()).toBe(0);
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => install({ printerId: i % 2 ? ids.printer : ids.other })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await quantity()).toBe(0);
    await intact();
  });

  it("impressora inativa não recebe; suprimento inativo pode ser usado até zerar", async () => {
    await updateSupply(db, ids.admin, { id: ids.black, manufacturerId: ids.hp, code: "A1", color: "PRETO", active: false });
    await install();
    await changePrinterStatus(db, ids.admin, { id: ids.printer, to: "INATIVA", reason: "baixa" });
    await failsWith(install(), "DADOS_INVALIDOS", "printerId");
  });

  it("solicitante não instala nem é responsável", async () => {
    await failsWith(install({}, ids.user), "SEM_PERMISSAO");
    await failsWith(install({ technicianId: ids.user }), "DADOS_INVALIDOS", "technicianId");
  });
});

describe("substituição", () => {
  const replace = (replacedId: number, extra: Partial<Input> = {}) => install({ supplyId: ids.spare, replacedId, removalReason: "ESGOTADO", removalDestination: "DESCARTADO", ...extra });

  it("encerra a instalação anterior e liga uma à outra, sem mexer no estoque do item retirado", async () => {
    const first = await install({ installedOn: "2026-03-05" });
    const second = await replace(first.id);
    expect(await get(first.id)).toMatchObject({ removedAt: NOW, removedById: ids.tech, removalReason: "ESGOTADO", removalDestination: "DESCARTADO", replacedById: second.id });
    expect([await quantity(), await quantity(ids.spare)]).toEqual([2, 2]);
    await intact();
  });

  it("unidade devolvida volta ao estoque, com justificativa", async () => {
    const first = await install();
    await failsWith(replace(first.id, { removalReason: "INCOMPATIVEL", removalDestination: "DEVOLVIDO_ESTOQUE" }), "DADOS_INVALIDOS", "removalNotes");
    await failsWith(replace(first.id, { removalDestination: "DEVOLVIDO_ESTOQUE", removalNotes: "x" }), "DADOS_INVALIDOS", "removalDestination");
    await replace(first.id, { removalReason: "INCOMPATIVEL", removalDestination: "DEVOLVIDO_ESTOQUE", removalNotes: "lacrado" });
    expect(await quantity()).toBe(3);
    const back = await db.stockMovement.findFirstOrThrow({ where: { type: "DEVOLUCAO_ESTOQUE" } });
    expect(back).toMatchObject({ installationId: first.id, reason: "lacrado", sectorId: ids.rh });
    await failsWith(reverseMovement(db, ids.admin, { movementId: back.id, reason: "x" }), "DADOS_INVALIDOS");
    await intact();
  });

  it("exige motivo e destino; recusa item de outra impressora, já retirado ou posterior à data", async () => {
    const first = await install({ installedOn: "2026-03-10" });
    await failsWith(install({ replacedId: first.id }), "DADOS_INVALIDOS", "removalReason");
    await failsWith(replace(first.id, { printerId: ids.other }), "DADOS_INVALIDOS", "replacedId");
    await failsWith(replace(first.id, { installedOn: "2026-03-09" }), "DADOS_INVALIDOS", "installedOn");
    await replace(first.id, { installedOn: "2026-03-10" });
    await failsWith(replace(first.id), "CONFLITO", "replacedId");
    expect(await quantity(ids.spare)).toBe(2);
  });

  it("sem estoque do item novo, o anterior continua instalado", async () => {
    const first = await install();
    await failsWith(replace(first.id, { quantity: 9 }), "ESTOQUE_INSUFICIENTE");
    expect(await get(first.id)).toMatchObject({ removedAt: null, replacedById: null });
  });
});

describe("anulação", () => {
  const annul = (installationId: number, actor = ids.admin, reason = "registrada errada") => voidInstallation(db, actor, { installationId, reason });

  it("estorna a saída e marca a instalação; só uma vez", async () => {
    const done = await install();
    const results = await Promise.allSettled([annul(done.id), annul(done.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await get(done.id)).toMatchObject({ voidedById: ids.admin, voidReason: "registrada errada" });
    expect(await quantity()).toBe(3);
    await intact();
  });

  it("anular a troca devolve o item anterior à impressora e desfaz a devolução", async () => {
    const first = await install();
    const second = await install({ supplyId: ids.spare, replacedId: first.id, removalReason: "INCOMPATIVEL", removalDestination: "DEVOLVIDO_ESTOQUE", removalNotes: "lacrado" });
    await annul(second.id);
    expect(await get(first.id)).toMatchObject({ removedAt: null, removedById: null, removalReason: null, removalDestination: null, removalNotes: null, replacedById: null });
    expect([await quantity(), await quantity(ids.spare)]).toEqual([2, 3]);
    await intact();
  });

  it("recusa técnico, falta de justificativa, inexistente e instalação já retirada", async () => {
    const first = await install();
    await failsWith(annul(first.id, ids.tech), "SEM_PERMISSAO");
    await failsWith(annul(first.id, ids.admin, " "), "DADOS_INVALIDOS", "reason");
    await failsWith(annul(999_999), "NAO_ENCONTRADO");
    await install({ supplyId: ids.spare, replacedId: first.id, removalReason: "ESGOTADO", removalDestination: "DESCARTADO" });
    await failsWith(annul(first.id), "DADOS_INVALIDOS");
  });
});

describe("consultas", () => {
  it("lista por situação e oferece só o que é compatível e está instalado", async () => {
    const first = await install({ installedOn: "2026-03-05" });
    const second = await install({ supplyId: ids.spare, replacedId: first.id, removalReason: "ESGOTADO", removalDestination: "DESCARTADO" });
    const wrong = await install({ printerId: ids.other });
    await voidInstallation(db, ids.admin, { installationId: wrong.id, reason: "x" });
    const list = async (query: Record<string, string>) => (await listInstallations(db, parseInstallationFilters(query))).items.map((i) => i.id);
    expect(await list({})).toEqual([wrong.id, second.id, first.id]);
    expect(await list({ situacao: "instaladas" })).toEqual([second.id]);
    expect(await list({ situacao: "retiradas" })).toEqual([first.id]);
    expect(await list({ situacao: "anuladas" })).toEqual([wrong.id]);
    expect(await list({ impressora: String(ids.other) })).toEqual([wrong.id]);
    expect(await list({ q: "a1x" })).toEqual([second.id]);
    const choices = await getInstallationChoices(db);
    const printer = choices.printers.find((p) => p.id === ids.printer)!;
    expect(printer.supplyInstallations.map((i) => i.id)).toEqual([second.id]);
    expect(choices.compatibilities.map((c) => c.tonerModel.code).sort()).toEqual(["A1", "A1X"]);
    expect(choices.technicians.map((t) => t.id).sort()).toEqual([ids.admin, ids.tech].sort());
  });
});
