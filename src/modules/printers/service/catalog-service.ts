// Fabricantes e modelos de impressora. Somente administradores; a exclusão fica em exclusion-service.
import type { Manufacturer, PrinterModel, PrismaClient } from "@/generated/prisma/client";
import { PrinterError } from "../domain/rules";
import { manufacturerSchema, printerModelSchema, type ManufacturerInput, type PrinterModelInput } from "../domain/schemas";
import { guardUnique, loadRegistrar, parse, type Tx } from "./shared";

type Db = PrismaClient;

export async function createManufacturer(db: Db, actorId: number, input: ManufacturerInput): Promise<Manufacturer> {
  const data = parse(manufacturerSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await assertUniqueManufacturer(tx, data.name);
      return tx.manufacturer.create({ data });
    }),
  );
}

export async function updateManufacturer(
  db: Db,
  actorId: number,
  input: ManufacturerInput & { id: number; active: boolean },
): Promise<Manufacturer> {
  const data = parse(manufacturerSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      if (!(await tx.manufacturer.findUnique({ where: { id: input.id, excludedAt: null } }))) throw new PrinterError("NAO_ENCONTRADO", "Fabricante não encontrado.");
      await assertUniqueManufacturer(tx, data.name, input.id);
      return tx.manufacturer.update({ where: { id: input.id }, data: { ...data, active: input.active } });
    }),
  );
}

export async function createPrinterModel(db: Db, actorId: number, input: PrinterModelInput): Promise<PrinterModel> {
  const data = parse(printerModelSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await assertActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueModel(tx, data.manufacturerId, data.name);
      return tx.printerModel.create({ data });
    }),
  );
}

export async function updatePrinterModel(
  db: Db,
  actorId: number,
  input: PrinterModelInput & { id: number; active: boolean },
): Promise<PrinterModel> {
  const data = parse(printerModelSchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      const model = await tx.printerModel.findUnique({ where: { id: input.id, excludedAt: null } });
      if (!model) throw new PrinterError("NAO_ENCONTRADO", "Modelo não encontrado.");
      if (data.manufacturerId !== model.manufacturerId) await assertActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueModel(tx, data.manufacturerId, data.name, model.id);
      return tx.printerModel.update({ where: { id: model.id }, data: { ...data, active: input.active } });
    }),
  );
}

async function assertActiveManufacturer(tx: Tx, id: number) {
  const manufacturer = await tx.manufacturer.findUnique({ where: { id } });
  if (!manufacturer?.active) throw new PrinterError("DADOS_INVALIDOS", "Fabricante inválido ou inativo.", "manufacturerId");
}

async function assertUniqueManufacturer(tx: Tx, name: string, exceptId?: number) {
  const existing = await tx.manufacturer.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (existing) throw new PrinterError("DUPLICADO", `Já existe o fabricante "${existing.name}"${existing.excludedAt ? " (excluído)" : ""}.`, "name");
}

async function assertUniqueModel(tx: Tx, manufacturerId: number, name: string, exceptId?: number) {
  const existing = await tx.printerModel.findFirst({
    where: { manufacturerId, name: { equals: name, mode: "insensitive" }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (existing) throw new PrinterError("DUPLICADO", `Este fabricante já tem o modelo "${existing.name}"${existing.excludedAt ? " (excluído)" : ""}.`, "name");
}
