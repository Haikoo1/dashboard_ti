// Conferência do estoque (somente leitura): cada saldo é refeito pelas movimentações.
import type { PrismaClient } from "@/generated/prisma/client";

export async function checkSupplyIntegrity(db: PrismaClient) {
  const supplies = await db.tonerModel.findMany({
    orderBy: { id: "asc" },
    select: {
      code: true,
      manufacturer: { select: { name: true } },
      stock: { select: { quantity: true, lastMovementAt: true } },
      movements: { orderBy: { id: "asc" }, select: { quantity: true, balanceBefore: true, balanceAfter: true, createdAt: true } },
    },
  });

  let movements = 0;
  const problems: { name: string; problems: string[] }[] = [];
  for (const s of supplies) {
    movements += s.movements.length;
    const found: string[] = [];
    let balance = 0;
    for (const m of s.movements) {
      if (m.balanceBefore !== balance) found.push(`saldo anterior ${m.balanceBefore} não continua o saldo ${balance}`);
      if (Math.abs(m.balanceAfter - m.balanceBefore) !== m.quantity) found.push(`quantidade ${m.quantity} não explica o saldo`);
      balance = m.balanceAfter;
    }
    if (!s.stock) {
      found.push("sem linha de estoque");
    } else {
      if (s.stock.quantity !== balance) found.push(`saldo gravado ${s.stock.quantity}, histórico dá ${balance}`);
      if (s.stock.lastMovementAt?.getTime() !== s.movements.at(-1)?.createdAt.getTime()) {
        found.push("data da última movimentação não confere com o histórico");
      }
    }
    if (found.length > 0) problems.push({ name: `${s.manufacturer.name} ${s.code}`, problems: found });
  }
  // Toda instalação tem uma saída; ela está estornada se, e só se, a instalação foi anulada.
  const installations = await db.supplyInstallation.findMany({
    orderBy: { id: "asc" },
    select: { id: true, voidedAt: true, movements: { where: { type: "SAIDA_INSTALACAO" }, select: { reversedBy: { select: { id: true } } } } },
  });
  for (const i of installations) {
    const found: string[] = [];
    if (i.movements.length !== 1) found.push(`deveria ter uma saída e tem ${i.movements.length}`);
    else if (Boolean(i.movements[0].reversedBy) !== Boolean(i.voidedAt)) found.push("anulação e estorno da saída não conferem");
    if (found.length > 0) problems.push({ name: `Instalação ${i.id}`, problems: found });
  }
  return { supplies: supplies.length, movements, problems };
}
