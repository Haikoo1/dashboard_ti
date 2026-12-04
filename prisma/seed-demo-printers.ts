// Impressoras FICTÍCIAS do banco de demonstração. Gravadas pelos mesmos services
// da aplicação (cada uma com o próprio histórico). Sem sorteio: não altera a
// sequência aleatória que gera os PRs.
import type { PrismaClient } from "../src/generated/prisma/client";
import type { MaintenanceType, PrinterStatus } from "../src/generated/prisma/enums";
import { createManufacturer, createPrinterModel } from "../src/modules/printers/service/catalog-service";
import { editTicket } from "../src/modules/tickets/service/ticket-service";
import { cancelMaintenance, concludeMaintenance, openMaintenance, updateMaintenance } from "../src/modules/printers/service/maintenance-service";
import { changePrinterStatus, createPrinter } from "../src/modules/printers/service/printer-service";
import { addTonerCompatibility } from "../src/modules/supplies/service/compatibility-service";
import { createSupply } from "../src/modules/supplies/service/supply-service";

type ModelSpec = [manufacturer: string, name: string, kind: "IMPRESSORA" | "MULTIFUNCIONAL" | "ETIQUETAS", technology: "LASER" | "JATO_DE_TINTA" | "TERMICA", color: "sim" | "nao"];

const MODELS: ModelSpec[] = [
  ["HP", "LaserJet Pro M404dn", "IMPRESSORA", "LASER", "nao"],
  ["HP", "Color LaserJet Pro M479fdw", "MULTIFUNCIONAL", "LASER", "sim"],
  ["Brother", "HL-L6202DW", "IMPRESSORA", "LASER", "nao"],
  ["Brother", "DCP-L5652DN", "MULTIFUNCIONAL", "LASER", "nao"],
  ["Epson", "EcoTank L3250", "MULTIFUNCIONAL", "JATO_DE_TINTA", "sim"],
  ["Kyocera", "ECOSYS M2040dn", "MULTIFUNCIONAL", "LASER", "nao"],
  ["Zebra", "ZD220", "ETIQUETAS", "TERMICA", "nao"],
];

const STATUS_CASES: Record<number, [PrinterStatus, string]> = {
  3: ["MANUTENCAO", "Unidade fusora com defeito (fictício)."],
  9: ["INDISPONIVEL", "Sem comunicação na rede (fictício)."],
  14: ["MANUTENCAO", "Troca do kit de tração (fictício)."],
  20: ["INATIVA", "Substituída por equipamento novo (fictício)."],
};

export async function seedDemoPrinters(db: PrismaClient): Promise<number> {
  if ((await db.printer.count()) > 0) return 0;
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  const sectors = await db.sector.findMany({ where: { active: true }, orderBy: { id: "asc" } });
  const technicians = await db.user.findMany({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });

  const manufacturers = new Map<string, number>();
  const modelIds: number[] = [];
  for (const [maker, name, kind, technology, color] of MODELS) {
    if (!manufacturers.has(maker)) manufacturers.set(maker, (await createManufacturer(db, admin.id, { name: maker })).id);
    modelIds.push((await createPrinterModel(db, admin.id, { manufacturerId: manufacturers.get(maker)!, name, kind, technology, color })).id);
  }

  const total = 28;
  const start = Date.UTC(2025, 5, 2, 12);
  for (let i = 0; i < total; i++) {
    const sector = sectors[i % sectors.length];
    const usb = i % 9 === 8;
    const code = String(i + 1).padStart(2, "0");
    const createdAt = new Date(start + i * 24 * 3_600_000);
    const printer = await createPrinter(
      db,
      admin.id,
      {
        name: `IMP-${code}`,
        modelId: modelIds[(i * 3) % modelIds.length],
        sectorId: sector.id,
        serialNumber: `DEMO-SN-${1000 + i}`,
        assetTag: i % 7 === 6 ? "" : `PAT-${5000 + i}`,
        location: `${1 + (i % 3)}º andar`,
        room: i % 2 === 0 ? `Sala ${101 + i}` : "",
        responsibleId: i % 4 === 0 ? technicians[i % technicians.length].id : undefined,
        connection: usb ? "USB" : "REDE",
        ipAddress: usb ? "" : `10.20.${1 + (i % 3)}.${20 + i}`,
        hostname: usb ? "" : `imp-${code}.demo.local`,
        port: usb ? "USB001" : "RAW 9100",
        notes: "Equipamento fictício de demonstração.",
      },
      { now: createdAt },
    );
    const change = STATUS_CASES[i];
    if (change) await changePrinterStatus(db, admin.id, { id: printer.id, to: change[0], reason: change[1] }, { now: new Date(createdAt.getTime() + 200 * 24 * 3_600_000) });
  }
  return total;
}

type MaintenanceCase = [printer: string, type: MaintenanceType, problem: string, daysAfterRegistration: number, outcome: "concluida" | "cancelada" | "aberta" | "andamento", text: string];

const MAINTENANCE_CASES: MaintenanceCase[] = [
  ["IMP-01", "PREVENTIVA", "Revisão anual programada (fictício).", 90, "concluida", "Limpeza interna e conferência dos roletes (fictício)."],
  ["IMP-02", "IMPRESSAO", "Páginas saindo com faixas verticais (fictício).", 120, "concluida", "Limpeza do vidro do laser (fictício)."],
  ["IMP-05", "TROCA_DE_PECAS", "Atolamento frequente na bandeja 2 (fictício).", 150, "concluida", "Troca do rolete de tração (fictício)."],
  ["IMP-07", "CONEXAO", "Impressora some da rede (fictício).", 160, "concluida", "IP fixado e cabo substituído (fictício)."],
  ["IMP-08", "CONFIGURACAO", "Configurar digitalização para e-mail (fictício).", 100, "cancelada", "Solicitação aberta em duplicidade (fictício)."],
  ["IMP-11", "LIMPEZA", "Acúmulo de resíduo de toner (fictício).", 180, "concluida", "Aspiração e limpeza do compartimento (fictício)."],
  ["IMP-17", "CORRETIVA", "Painel não responde ao toque (fictício).", 230, "andamento", "Aguardando peça do fornecedor (fictício)."],
  ["IMP-04", "CORRETIVA", "Unidade fusora com defeito (fictício).", 201, "andamento", "Fusora com desgaste (fictício)."],
  ["IMP-15", "TROCA_DE_PECAS", "Troca do kit de tração (fictício).", 201, "aberta", ""],
];

/** Manutenções fictícias, pelos services; não muda o status das impressoras. */
export async function seedDemoMaintenances(db: PrismaClient): Promise<number> {
  if ((await db.maintenance.count()) > 0) return 0;
  const technicians = await db.user.findMany({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });
  let total = 0;
  for (const [index, [name, type, problem, days, outcome, text]] of MAINTENANCE_CASES.entries()) {
    const printer = await db.printer.findFirst({ where: { name } });
    if (!printer || printer.status === "INATIVA") continue;
    const technicianId = technicians[index % technicians.length].id;
    const at = (hours: number) => ({ now: new Date(printer.createdAt.getTime() + (days * 24 + hours) * 3_600_000) });
    const maintenance = await openMaintenance(db, technicianId, { printerId: printer.id, type, problem, technicianId }, at(1));
    if (outcome === "concluida") await concludeMaintenance(db, technicianId, { id: maintenance.id, solution: text }, at(30));
    if (outcome === "cancelada") await cancelMaintenance(db, technicianId, { id: maintenance.id, reason: text }, at(5));
    if (outcome === "andamento") {
      await updateMaintenance(db, technicianId, { id: maintenance.id, type, problem, technicianId, status: "EM_ANDAMENTO", diagnosis: text }, at(8));
    }
    total++;
  }
  return total;
}

/**
 * Vincula impressoras aos PRs fictícios da categoria "Impressoras" ainda em
 * atendimento (PR encerrado não recebe vínculo), pelo service de PRs.
 */
export async function seedDemoTicketPrinters(db: PrismaClient): Promise<number> {
  if ((await db.ticket.count({ where: { printerId: { not: null } } })) > 0) return 0;
  const technician = await db.user.findFirstOrThrow({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });
  const printers = await db.printer.findMany({ where: { status: { not: "INATIVA" } }, orderBy: { id: "asc" } });
  const tickets = await db.ticket.findMany({
    where: { status: { in: ["ABERTO", "EM_ANDAMENTO", "PENDENTE"] }, category: { name: "Impressoras" } },
    orderBy: { number: "asc" },
    select: { id: true, sectorId: true },
  });
  if (printers.length === 0) return 0;
  for (const [index, ticket] of tickets.entries()) {
    const sameSector = printers.filter((p) => p.sectorId === ticket.sectorId);
    const pool = sameSector.length > 0 ? sameSector : printers;
    await editTicket(db, technician.id, { ticketId: ticket.id, printerId: pool[index % pool.length].id });
  }
  return tickets.length;
}

// Códigos inventados ("DEMO-..."): não descrevem a compatibilidade de produtos reais.
type TonerSpec = [maker: string, code: string, color: "PRETO" | "CIANO" | "MAGENTA" | "AMARELO", yieldPages: number, models: string[]];

const TONERS: TonerSpec[] = [
  ["HP", "DEMO-H10", "PRETO", 3000, ["LaserJet Pro M404dn"]],
  ["HP", "DEMO-H10X", "PRETO", 10000, ["LaserJet Pro M404dn"]],
  ["HP", "DEMO-H20K", "PRETO", 2400, ["Color LaserJet Pro M479fdw"]],
  ["HP", "DEMO-H20C", "CIANO", 2100, ["Color LaserJet Pro M479fdw"]],
  ["HP", "DEMO-H20M", "MAGENTA", 2100, ["Color LaserJet Pro M479fdw"]],
  ["HP", "DEMO-H20Y", "AMARELO", 2100, ["Color LaserJet Pro M479fdw"]],
  ["Brother", "DEMO-B30", "PRETO", 8000, ["HL-L6202DW", "DCP-L5652DN"]],
  ["Kyocera", "DEMO-K40", "PRETO", 7200, ["ECOSYS M2040dn"]],
];

/** Toners fictícios e compatibilidade, pelo service de toners. */
export async function seedDemoToners(db: PrismaClient): Promise<number> {
  if ((await db.tonerModel.count()) > 0) return 0;
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  for (const [maker, code, color, yieldPages, models] of TONERS) {
    const manufacturer = await db.manufacturer.findFirstOrThrow({ where: { name: maker } });
    const toner = await createSupply(db, admin.id, { manufacturerId: manufacturer.id, code, color, yieldPages, description: "Toner fictício" });
    for (const name of models) {
      const model = await db.printerModel.findFirstOrThrow({ where: { name, manufacturerId: manufacturer.id } });
      await addTonerCompatibility(db, admin.id, { printerModelId: model.id, tonerModelId: toner.id });
    }
  }
  return TONERS.length;
}
