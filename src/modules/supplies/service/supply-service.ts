// Cadastro dos modelos de suprimento, com histórico de quem mudou o quê.
// Nada é excluído: tirar de uso é desativar. O saldo não é alterado aqui.
import type { PrismaClient, TonerModel } from "@/generated/prisma/client";
import type { SupplyType, TonerColor } from "@/generated/prisma/enums";
import type { SupplyChanges } from "../domain/events";
import { SupplyError, requiresColor } from "../domain/rules";
import { supplySchema, type SupplyInput } from "../domain/schemas";
import { guardUnique, loadRegistrar, parse, type Tx } from "./shared";

export async function createSupply(db: PrismaClient, actorId: number, input: SupplyInput): Promise<TonerModel> {
  const data = parse(supplySchema, input);
  const type = data.type ?? "TONER";
  assertColor(type, data.color);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await loadActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueCode(tx, data.manufacturerId, data.code);
      // Todo modelo nasce com a linha de estoque zerada; o saldo só muda por movimentação.
      const supply = await tx.tonerModel.create({ data: { ...data, type, name: data.name ?? data.code } });
      await tx.supplyStock.create({ data: { supplyId: supply.id } });
      await tx.supplyEvent.create({ data: { supplyId: supply.id, actorId, type: "CADASTRO" } });
      return supply;
    }),
    "code",
  );
}

export async function updateSupply(
  db: PrismaClient,
  actorId: number,
  input: SupplyInput & { id: number; active: boolean; expectedUpdatedAt?: Date },
): Promise<TonerModel> {
  const data = parse(supplySchema, input);
  return guardUnique(
    db.$transaction(async (tx) => {
      await loadRegistrar(tx, actorId);
      await tx.$queryRaw`SELECT id FROM modelos_toner WHERE id = ${input.id} FOR NO KEY UPDATE`;
      const current = await tx.tonerModel.findUnique({ where: { id: input.id, excludedAt: null }, include: { manufacturer: true } });
      if (!current) throw new SupplyError("NAO_ENCONTRADO", "Suprimento não encontrado.");
      if (input.expectedUpdatedAt && input.expectedUpdatedAt.getTime() !== current.updatedAt.getTime()) {
        throw new SupplyError("CONFLITO", "O cadastro foi alterado por outra pessoa. Confira a versão atual.");
      }

      const type = data.type ?? current.type;
      assertColor(type, data.color);
      // Nome omitido: mantém; se ainda era o código, acompanha o código novo.
      const name = data.name ?? (current.name === current.code ? data.code : current.name);
      const manufacturer =
        data.manufacturerId === current.manufacturerId ? current.manufacturer : await loadActiveManufacturer(tx, data.manufacturerId);
      await assertUniqueCode(tx, data.manufacturerId, data.code, current.id);

      const next = { ...data, type, name };
      const changes: SupplyChanges = {};
      const compare = (key: keyof SupplyChanges, before: string | number | null, after: string | number | null) => {
        if (before !== after) changes[key] = { de: before, para: after };
      };
      compare("nome", current.name, next.name);
      compare("fabricante", current.manufacturer.name, manufacturer.name);
      compare("codigo", current.code, next.code);
      compare("tipo", current.type, next.type);
      compare("cor", current.color, next.color);
      compare("tecnologia", current.technology, next.technology);
      compare("origem", current.origin, next.origin);
      compare("capacidade", current.capacity, next.capacity);
      compare("rendimento", current.yieldPages, next.yieldPages);
      compare("descricao", current.description, next.description);
      compare("observacoes", current.notes, next.notes);

      const edited = Object.keys(changes).length > 0;
      const toggled = input.active !== current.active;
      if (!edited && !toggled) return tx.tonerModel.findUniqueOrThrow({ where: { id: current.id } });

      if (edited) await tx.supplyEvent.create({ data: { supplyId: current.id, actorId, type: "DADOS_ALTERADOS", changes } });
      if (toggled) await tx.supplyEvent.create({ data: { supplyId: current.id, actorId, type: input.active ? "ATIVADO" : "DESATIVADO" } });
      return tx.tonerModel.update({ where: { id: current.id }, data: { ...next, active: input.active } });
    }),
    "code",
  );
}

function assertColor(type: SupplyType, color: TonerColor | null) {
  if (requiresColor(type) && !color) throw new SupplyError("DADOS_INVALIDOS", "Escolha a cor.", "color");
}

async function loadActiveManufacturer(tx: Tx, id: number) {
  const manufacturer = await tx.manufacturer.findUnique({ where: { id } });
  if (!manufacturer?.active) throw new SupplyError("DADOS_INVALIDOS", "Fabricante inválido ou inativo.", "manufacturerId");
  return manufacturer;
}

async function assertUniqueCode(tx: Tx, manufacturerId: number, code: string, exceptId?: number) {
  const existing = await tx.tonerModel.findFirst({
    where: { manufacturerId, code: { equals: code, mode: "insensitive" }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (existing) throw new SupplyError("DUPLICADO", `Este fabricante já tem o código "${existing.code}".`, "code");
}
