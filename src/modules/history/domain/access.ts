// Quem pode consultar o Histórico (telas e exportações): a equipe de TI.
// Solicitantes acompanham os próprios PRs pela página de PRs.
import type { UserRole } from "@/generated/prisma/enums";
import { isStaff } from "@/modules/tickets/domain/rules";

export function canAccessHistory(viewer: { role: UserRole; active: boolean } | null): boolean {
  return viewer !== null && viewer.active && isStaff(viewer.role);
}
