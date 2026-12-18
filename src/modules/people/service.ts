// Operações dos setores. Só o administrador ativo (o dono) altera.
//
// Nada é excluído: setor fora de uso é desativado, preservando o histórico dos PRs.
import type { Prisma, PrismaClient, Sector } from "@/generated/prisma/client";
import type { z } from "zod";
import { PeopleError, sectorSchema, type SectorInput } from "./domain";

type Db = PrismaClient;
type Tx = Prisma.TransactionClient;

async function assertCanManage(tx: Tx, actorId: number | null) {
  const actor = actorId === null ? null : await tx.user.findUnique({ where: { id: actorId } });
  if (!actor?.active || actor.role !== "ADMIN") {
    throw new PeopleError("SEM_PERMISSAO", "Sem permissão para alterar os setores.");
  }
}

// ---------------------------------------------------------------------------
// Setores
// ---------------------------------------------------------------------------

export async function createSector(db: Db, actorId: number | null, input: SectorInput): Promise<Sector> {
  const data = parse(sectorSchema, input);
  return db.$transaction(async (tx) => {
    await assertCanManage(tx, actorId);
    await assertUniqueSectorName(tx, data.name);
    return tx.sector.create({ data: { name: data.name } });
  });
}

export async function updateSector(
  db: Db,
  actorId: number | null,
  input: SectorInput & { id: number; active: boolean },
): Promise<Sector> {
  const data = parse(sectorSchema, input);
  return db.$transaction(async (tx) => {
    await assertCanManage(tx, actorId);
    const sector = await tx.sector.findUnique({ where: { id: input.id } });
    if (!sector) throw new PeopleError("NAO_ENCONTRADO", "Setor não encontrado.");
    await assertUniqueSectorName(tx, data.name, sector.id);
    return tx.sector.update({ where: { id: sector.id }, data: { name: data.name, active: input.active } });
  });
}

async function assertUniqueSectorName(tx: Tx, name: string, exceptId?: number) {
  const existing = await tx.sector.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (existing) throw new PeopleError("DUPLICADO", `Já existe o setor "${existing.name}".`, "name");
}

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new PeopleError("DADOS_INVALIDOS", issue?.message ?? "Dados inválidos.", issue?.path[0]?.toString());
  }
  return result.data;
}
