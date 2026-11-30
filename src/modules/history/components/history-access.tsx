// Acesso ao Histórico: somente a equipe de TI (técnicos e administradores).
// Sem login, a escolha do usuário identifica quem consulta; não é uma proteção
// real (limitação documentada no README).
import { ShieldAlert, UserRoundSearch } from "lucide-react";
import type { User } from "@/generated/prisma/client";
import { getCurrentUser } from "@/modules/people/current-user";
import { canAccessHistory } from "../domain/access";

export type HistoryAccess = { allowed: true; viewer: User } | { allowed: false; viewer: User | null };

export async function getHistoryAccess(): Promise<HistoryAccess> {
  const viewer = await getCurrentUser();
  return viewer && canAccessHistory(viewer) ? { allowed: true, viewer } : { allowed: false, viewer };
}

/** Aviso exibido no lugar do conteúdo quando o usuário atual não pode consultar o Histórico. */
export function HistoryAccessDenied({ viewer }: { viewer: User | null }) {
  const Icon = viewer ? ShieldAlert : UserRoundSearch;
  return (
    <section className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-gold-line bg-gold-soft text-gold">
        <Icon className="size-7" strokeWidth={1.6} />
      </span>
      <h3 className="mt-4 text-base font-semibold">{viewer ? "Consulta restrita à equipe de TI" : "Escolha quem está usando o sistema"}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
        {viewer
          ? "O Histórico reúne informações internas do atendimento e é consultado por técnicos e administradores. Seus PRs continuam disponíveis em PRs."
          : "O Histórico é consultado por técnicos e administradores. Escolha o usuário atual no canto superior direito."}
      </p>
    </section>
  );
}
