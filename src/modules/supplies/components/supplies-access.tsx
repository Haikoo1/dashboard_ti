// Acesso ao módulo: somente a equipe de TI. Sem login, não é proteção real
// (limitação documentada no README).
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
      title="Escolha quem está usando o sistema"
      message="Suprimentos são gerenciados pela equipe de TI. Escolha o usuário atual no canto superior direito."
    />
  );
}
