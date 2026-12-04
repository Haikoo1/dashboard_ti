// Instalação, substituição e anulação. Cada operação é uma única transação:
// registro da instalação, movimentações e saldos entram juntos ou nada entra.
import type { PrismaClient, SupplyInstallation } from "@/generated/prisma/client";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";
import { ACTIVE_STATUSES } from "@/modules/tickets/status";
import { resolveInstalledAt } from "../domain/installation";
import { SupplyError, canOperateSupplies } from "../domain/rules";
import { installationSchema, voidSchema, type InstallationInput, type VoidInput } from "../domain/schemas";
import { loadOperator, loadRegistrar, parse, type Tx } from "./shared";
import { lockStock, postMovement, postReversal } from "./stock-ledger";

type Options = { now?: Date };

export async function installSupply(db: PrismaClient, actorId: number, input: InstallationInput, { now = new Date() }: Options = {}): Promise<SupplyInstallation> {
  const data = parse(installationSchema, input);
  const installedAt = resolveInstalledAt(data.installedOn, now);
  if (!installedAt) throw new SupplyError("DADOS_INVALIDOS", "A data deve ser de hoje ou de até 30 dias atrás.", "installedOn");

  return db.$transaction(async (tx) => {
    await loadOperator(tx, actorId);
    // O PR é travado antes da impressora, a mesma ordem do ticket-service.
    const ticket = data.ticket ? await loadOpenTicket(tx, data.ticket) : null;
    const printer = await lockPrinter(tx, data.printerId);
    if (printer.status === "INATIVA") throw new SupplyError("DADOS_INVALIDOS", "Impressora inativa não recebe instalação.", "printerId");
    if (ticket?.printerId && ticket.printerId !== printer.id) throw new SupplyError("DADOS_INVALIDOS", "Este PR é de outra impressora.", "ticket");

    const compatible = await tx.tonerCompatibility.findFirst({ where: { printerModelId: printer.modelId, tonerModelId: data.supplyId, active: true } });
    if (!compatible) throw new SupplyError("DADOS_INVALIDOS", "Este suprimento não é compatível com o modelo da impressora.", "supplyId");

    const technicianId = data.technicianId ?? actorId;
    const technician = await tx.user.findUnique({ where: { id: technicianId } });
    if (!technician?.active || !canOperateSupplies(technician.role)) throw new SupplyError("DADOS_INVALIDOS", "O responsável deve ser alguém ativo da equipe de TI.", "technicianId");

    const previous = data.replacedId ? await loadReplaceable(tx, data.replacedId, printer.id, installedAt) : null;
    const returned = previous && data.removalDestination === "DEVOLVIDO_ESTOQUE" ? previous : null;
    await lockStocks(tx, [data.supplyId, ...(returned ? [returned.supplyId] : [])]);

    const installation = await tx.supplyInstallation.create({
      data: {
        printerId: printer.id,
        supplyId: data.supplyId,
        sectorId: printer.sectorId,
        quantity: data.quantity,
        installedAt,
        createdAt: now,
        technicianId,
        registeredById: actorId,
        notes: data.notes,
        ticketId: ticket?.id,
      },
    });
    const place = { actorId, printerId: printer.id, now };
    await postMovement(tx, { ...place, supplyId: data.supplyId, type: "SAIDA_INSTALACAO", quantity: data.quantity, sectorId: printer.sectorId, installationId: installation.id, ticketId: ticket?.id });

    if (previous) {
      await tx.supplyInstallation.update({
        where: { id: previous.id },
        data: { removedAt: installedAt, removedById: actorId, removalReason: data.removalReason, removalDestination: data.removalDestination, removalNotes: data.removalNotes, replacedById: installation.id },
      });
    }
    if (returned) {
      // Setor e PR são os da instalação retirada, para o consumo deles ser descontado.
      await postMovement(tx, { ...place, supplyId: returned.supplyId, type: "DEVOLUCAO_ESTOQUE", quantity: returned.quantity, sectorId: returned.sectorId, installationId: returned.id, ticketId: returned.ticketId, reason: data.removalNotes });
    }
    return installation;
  });
}

/** Registro feito errado: a saída é estornada e, se era uma troca, o item anterior volta a constar instalado. */
export async function voidInstallation(db: PrismaClient, actorId: number, input: VoidInput, { now = new Date() }: Options = {}): Promise<SupplyInstallation> {
  const { installationId, reason } = parse(voidSchema, input);
  return db.$transaction(async (tx) => {
    await loadRegistrar(tx, actorId);
    const found = await tx.supplyInstallation.findUnique({ where: { id: installationId }, select: { printerId: true } });
    if (!found) throw new SupplyError("NAO_ENCONTRADO", "Instalação não encontrada.");
    await lockPrinter(tx, found.printerId);
    const installation = await tx.supplyInstallation.findUniqueOrThrow({ where: { id: installationId } });
    if (installation.voidedAt) throw new SupplyError("CONFLITO", "Esta instalação já foi anulada.");
    if (installation.removedAt) throw new SupplyError("DADOS_INVALIDOS", "Só a instalação em uso pode ser anulada; esta já foi retirada.");

    const previous = await tx.supplyInstallation.findFirst({ where: { replacedById: installation.id } });
    const exit = await tx.stockMovement.findFirstOrThrow({ where: { installationId, type: "SAIDA_INSTALACAO" } });
    const giveBack = previous && (await tx.stockMovement.findFirst({ where: { installationId: previous.id, type: "DEVOLUCAO_ESTOQUE", reversedBy: null } }));
    await lockStocks(tx, [exit.supplyId, ...(giveBack ? [giveBack.supplyId] : [])]);

    const undo = { actorId, reason, now };
    await postReversal(tx, exit, undo);
    if (giveBack) await postReversal(tx, giveBack, undo);
    if (previous) {
      await tx.supplyInstallation.update({
        where: { id: previous.id },
        data: { removedAt: null, removedById: null, removalReason: null, removalDestination: null, removalNotes: null, replacedById: null },
      });
    }
    return tx.supplyInstallation.update({ where: { id: installationId }, data: { voidedAt: now, voidedById: actorId, voidReason: reason } });
  });
}

/** Leitura travada: o PR não muda enquanto a instalação é gravada. Nada é escrito nele. */
async function loadOpenTicket(tx: Tx, raw: string) {
  const number = parseTicketNumber(raw);
  if (!number) throw new SupplyError("DADOS_INVALIDOS", "Informe o PR no formato PR-AAAA-NNNN.", "ticket");
  await tx.$queryRaw`SELECT id FROM prs WHERE numero = ${number} FOR SHARE`;
  const ticket = await tx.ticket.findUnique({ where: { number }, select: { id: true, status: true, printerId: true } });
  if (!ticket) throw new SupplyError("DADOS_INVALIDOS", `${number} não existe.`, "ticket");
  if (!(ACTIVE_STATUSES as readonly string[]).includes(ticket.status)) throw new SupplyError("DADOS_INVALIDOS", "Só é possível vincular um PR em atendimento.", "ticket");
  return ticket;
}

/** Trava a impressora: instalações nela passam uma de cada vez. */
async function lockPrinter(tx: Tx, id: number) {
  const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM impressoras WHERE id = ${id} FOR NO KEY UPDATE`;
  if (locked.length === 0) throw new SupplyError("NAO_ENCONTRADO", "Impressora não encontrada.", "printerId");
  return tx.printer.findUniqueOrThrow({ where: { id } });
}

/** Sempre na mesma ordem, para duas trocas cruzadas não travarem uma à outra. */
async function lockStocks(tx: Tx, supplyIds: number[]) {
  for (const id of [...new Set(supplyIds)].sort((a, b) => a - b)) await lockStock(tx, id);
}

async function loadReplaceable(tx: Tx, id: number, printerId: number, installedAt: Date) {
  const previous = await tx.supplyInstallation.findUnique({ where: { id } });
  if (!previous || previous.printerId !== printerId) throw new SupplyError("DADOS_INVALIDOS", "O item retirado não é desta impressora.", "replacedId");
  if (previous.removedAt || previous.voidedAt) throw new SupplyError("CONFLITO", "Este item já não consta instalado.", "replacedId");
  if (installedAt < previous.installedAt) throw new SupplyError("DADOS_INVALIDOS", "A troca não pode ser anterior à instalação retirada.", "installedOn");
  return previous;
}
