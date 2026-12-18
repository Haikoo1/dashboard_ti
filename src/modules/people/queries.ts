// Consultas dos cadastros (somente leitura).
import type { PrismaClient } from "@/generated/prisma/client";
import type { UserRole } from "@/generated/prisma/enums";

type Db = PrismaClient;

export type SectorListItem = { id: number; name: string; active: boolean; tickets: number };

export async function listSectors(db: Db): Promise<SectorListItem[]> {
  const sectors = await db.sector.findMany({
    include: { _count: { select: { tickets: true } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  return sectors.map((s) => ({ id: s.id, name: s.name, active: s.active, tickets: s._count.tickets }));
}

export type UserOption = { id: number; name: string; role: UserRole; sectorName: string | null };

/** Usuários ativos, para seletores (solicitante, responsável). */
export async function listActiveUsers(db: Db): Promise<UserOption[]> {
  const users = await db.user.findMany({
    where: { active: true },
    include: { sector: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  return users.map((u) => ({ id: u.id, name: u.name, role: u.role, sectorName: u.sector?.name ?? null }));
}

/** Técnicos e administradores ativos: quem pode ser responsável por PRs. */
export async function listAvailableTechnicians(db: Db): Promise<UserOption[]> {
  return (await listActiveUsers(db)).filter((u) => u.role !== "SOLICITANTE");
}
