// Histórico FICTÍCIO de toners do banco de demonstração: compras, trocas, saídas e correções
// ao longo de quase um ano, com um caso de cada alerta. Tudo gravado pelos services da
// aplicação, em ordem cronológica. Sem sorteio.
import type { PrismaClient } from "../src/generated/prisma/client";
import { installSupply, voidInstallation } from "../src/modules/supplies/service/installation-service";
import { adjustStock, registerMovement } from "../src/modules/supplies/service/movement-service";
import { configureStock } from "../src/modules/supplies/service/stock-service";
import { updateSupply } from "../src/modules/supplies/service/supply-service";
import { ACTIVE_STATUSES } from "../src/modules/tickets/status";

const DAY = 86_400_000;
const MINUTE = 60_000;
/** Casos que alimentam os alertas. */
const ELEVATED = "DEMO-H10";
const INACTIVE = "DEMO-H10X";
const LOW = "DEMO-H20C";
const EMPTY = "DEMO-H20Y";

export async function seedDemoSupplyHistory(db: PrismaClient, now = new Date()): Promise<number> {
  if ((await db.stockMovement.count()) > 0) return 0;
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  const technicians = await db.user.findMany({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });
  const supplies = await db.tonerModel.findMany({ orderBy: { id: "asc" }, include: { printers: { where: { active: true } } } });
  const printers = await db.printer.findMany({ where: { status: { not: "INATIVA" } }, orderBy: { id: "asc" } });
  if (supplies.length === 0 || technicians.length === 0) return 0;

  const byCode = new Map(supplies.map((s) => [s.code, s]));
  const id = (code: string) => byCode.get(code)!.id;
  const printersOf = (code: string) => printers.filter((p) => byCode.get(code)!.printers.some((c) => c.printerModelId === p.modelId));
  const technician = (n: number) => technicians[n % technicians.length].id;
  const stockOf = async (supplyId: number) => (await db.supplyStock.findUniqueOrThrow({ where: { supplyId } })).quantity;

  let purchases = 0;
  const buy = (supplyId: number, quantity: number, at: Date) => {
    const type = purchases++ % 3 === 2 ? "ENTRADA_REPOSICAO" : "ENTRADA_COMPRA";
    return registerMovement(db, technician(purchases), { supplyId, type, quantity }, { now: at });
  };
  /** Compra o que faltar para o saldo chegar a "needed". */
  const ensure = async (supplyId: number, needed: number, at: Date, lot = 4) => {
    const quantity = await stockOf(supplyId);
    if (quantity < needed) await buy(supplyId, Math.max(lot, needed - quantity), new Date(at.getTime() - MINUTE));
  };

  /** Item em uso em cada par impressora/suprimento. */
  const inUse = new Map<string, number>();
  let installed = 0;
  const install = async (code: string, printerId: number, at: Date, extra: { ticket?: string; giveBack?: boolean } = {}) => {
    const supplyId = id(code);
    const key = `${printerId}:${supplyId}`;
    const replacedId = inUse.get(key);
    await ensure(supplyId, 1, at);
    const done = await installSupply(
      db,
      technician(installed),
      {
        printerId,
        supplyId,
        quantity: 1,
        ticket: extra.ticket,
        ...(replacedId && {
          replacedId,
          removalReason: extra.giveBack ? "OUTRO" : "ESGOTADO",
          removalDestination: extra.giveBack ? "DEVOLVIDO_ESTOQUE" : "DESCARTADO",
          removalNotes: extra.giveBack ? "Item retirado ainda lacrado (fictício)." : undefined,
        }),
      },
      { now: at },
    );
    inUse.set(key, done.id);
    installed++;
    return done;
  };

  type Step = { at: Date; run: () => Promise<unknown> };
  const steps: Step[] = [];
  const on = (daysAgo: number, minutes: number, run: (at: Date) => Promise<unknown>) => {
    const at = new Date(now.getTime() - daysAgo * DAY + minutes * MINUTE);
    steps.push({ at, run: () => run(at) });
  };

  // Compra de abertura e trocas de rotina em cada impressora compatível.
  let slot = 0;
  for (const [index, supply] of supplies.entries()) {
    on(330, index * 5, (at) => buy(supply.id, 6, at));
    for (const printer of printersOf(supply.code)) {
      const k = slot++;
      const interval = 70 + ((k * 17) % 50);
      // O modelo que será desativado deixou de ser instalado há alguns meses.
      const last = supply.code === INACTIVE ? 150 : 3;
      for (let day = 300 - ((k * 13) % 70); day > last; day -= interval) on(day, (k % 50) * 7, (at) => install(supply.code, printer.id, at));
    }
  }

  // Saídas que não são consumo, uma devolução ao estoque, uma anulação e uma contagem.
  on(60, -200, async (at) => {
    await ensure(id("DEMO-K40"), 2, at);
    await registerMovement(db, technician(1), { supplyId: id("DEMO-K40"), type: "DEVOLUCAO_FORNECEDOR", quantity: 1, reason: "Lote com vazamento (fictício)." }, { now: at });
  });
  on(45, -200, async (at) => {
    await ensure(id("DEMO-H20K"), 2, at);
    await registerMovement(db, technician(0), { supplyId: id("DEMO-H20K"), type: "SAIDA_TRANSFERENCIA", quantity: 1, destination: "Filial (fictícia)", reason: "Reposição da filial (fictício)." }, { now: at });
  });
  on(20, -200, async (at) => {
    await ensure(id("DEMO-B30"), 2, at);
    await registerMovement(db, technician(1), { supplyId: id("DEMO-B30"), type: "DESCARTE", quantity: 1, discardReason: "DANIFICADO", reason: "Caixa amassada no recebimento (fictício)." }, { now: at });
  });
  const brother = printersOf("DEMO-B30")[0];
  if (brother) {
    on(15, -200, (at) => install("DEMO-B30", brother.id, at));
    on(14, -200, (at) => install("DEMO-B30", brother.id, at, { giveBack: true }));
    on(8, -200, async (at) => {
      await ensure(id("DEMO-B30"), 1, at);
      const wrong = await installSupply(db, technician(0), { printerId: brother.id, supplyId: id("DEMO-B30"), quantity: 1 }, { now: at });
      await voidInstallation(db, admin.id, { installationId: wrong.id, reason: "Lançado na impressora errada (fictício)." }, { now: new Date(at.getTime() + 20 * MINUTE) });
    });
  }
  on(12, -200, async (at) => {
    const supplyId = id("DEMO-K40");
    await adjustStock(db, admin.id, { supplyId, counted: (await stockOf(supplyId)) + 1, reason: "Unidade encontrada no armário (fictício)." }, { now: at });
  });

  // Pico de consumo recente em um modelo.
  const peak = printersOf(ELEVATED)[0];
  if (peak) for (const day of [24, 19, 13, 9, 5, 2]) on(day, 90, (at) => install(ELEVATED, peak.id, at));

  steps.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const step of steps) await step.run();

  // Trocas ligadas aos PRs de impressora ainda em atendimento.
  const tickets = await db.ticket.findMany({
    where: { status: { in: [...ACTIVE_STATUSES] }, printerId: { not: null } },
    orderBy: { number: "asc" },
    select: { number: true, printerId: true },
  });
  for (const [index, ticket] of tickets.entries()) {
    const printer = printers.find((p) => p.id === ticket.printerId);
    const supply = printer && supplies.find((s) => s.code !== INACTIVE && s.code !== LOW && s.code !== EMPTY && printersOf(s.code).includes(printer));
    if (printer && supply) await install(supply.code, printer.id, new Date(now.getTime() - (90 - index) * MINUTE), { ticket: ticket.number });
  }

  // Situação atual: saldo, mínimo e local de cada modelo.
  const closing = new Date(now.getTime() - 30 * MINUTE);
  for (const [index, supply] of supplies.entries()) {
    let minimum = 2;
    if (supply.code === EMPTY) {
      const quantity = await stockOf(supply.id);
      if (quantity > 0) await registerMovement(db, technician(0), { supplyId: supply.id, type: "SAIDA_TRANSFERENCIA", quantity, destination: "Filial (fictícia)", reason: "Remanejamento (fictício)." }, { now: closing });
    } else if (supply.code === LOW) {
      await ensure(supply.id, 1, closing, 1);
      minimum = (await stockOf(supply.id)) + 1;
    } else {
      await ensure(supply.id, 3, closing);
    }
    await configureStock(db, admin.id, { supplyId: supply.id, minimum, unit: "unidade", location: `Almoxarifado de TI, prateleira ${1 + (index % 4)}` });
  }
  const old = byCode.get(INACTIVE)!;
  await updateSupply(db, admin.id, {
    id: old.id,
    manufacturerId: old.manufacturerId,
    code: old.code,
    color: old.color ?? undefined,
    yieldPages: old.yieldPages ?? undefined,
    description: old.description ?? undefined,
    active: false,
  });

  return installed;
}
