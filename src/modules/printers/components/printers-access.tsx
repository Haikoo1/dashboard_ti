// Acesso ao módulo: somente a equipe de TI. Sem login, não é proteção real
// (limitação documentada no README).
import { ShieldAlert, UserRoundSearch } from "lucide-react";
import type { User } from "@/generated/prisma/client";
import { getCurrentUser } from "@/modules/people/current-user";
import { canOperatePrinters } from "../domain/rules";

export type PrintersAccess = { allowed: true; viewer: User } | { allowed: false; viewer: User | null };

export async function getPrintersAccess(): Promise<PrintersAccess> {
  const viewer = await getCurrentUser();
  return viewer && canOperatePrinters(viewer.role) ? { allowed: true, viewer } : { allowed: false, viewer };
}

export function PrintersNotice({ title, message, restricted = true }: { title: string; message: string; restricted?: boolean }) {
  const Icon = restricted ? ShieldAlert : UserRoundSearch;
  return (
    <section className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-7" strokeWidth={1.6} />
      </span>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{message}</p>
    </section>
  );
}

export function PrintersAccessDenied({ viewer }: { viewer: User | null }) {
  return viewer ? (
    <PrintersNotice title="Área restrita à equipe de TI" message="O cadastro de impressoras é usado por técnicos e administradores." />
  ) : (
    <PrintersNotice
      restricted={false}
      title="Escolha quem está usando o sistema"
      message="Impressoras são gerenciadas por técnicos e administradores. Escolha o usuário atual no canto superior direito."
    />
  );
}
