// Acesso ao módulo: somente a equipe de TI.
// Quem protege o sistema é o login.
import { NO_OWNER_MESSAGE } from "@/modules/people/owner";
import type { User } from "@/generated/prisma/client";
import { getCurrentUser } from "@/modules/people/current-user";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canViewSupplies } from "../domain/rules";

export type SuppliesAccess = { allowed: true; viewer: User } | { allowed: false; viewer: User | null };

export async function getSuppliesAccess(): Promise<SuppliesAccess> {
  const viewer = await getCurrentUser();
  return viewer && canViewSupplies(viewer.role) ? { allowed: true, viewer } : { allowed: false, viewer };
}

export function SuppliesAccessDenied({ viewer }: { viewer: User | null }) {
  return viewer ? (
    <PrintersNotice title="Área restrita à equipe de TI" message="Os suprimentos são consultados por técnicos e administradores." />
  ) : (
    <PrintersNotice
      restricted={false}
      title="Conta não encontrada"
      message={NO_OWNER_MESSAGE}
    />
  );
}
