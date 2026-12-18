// Entrada de todas as telas do cofre: quem está usando o sistema, o que o perfil pode fazer e o
// estado da trava de senhas. Quem protege o sistema é o login.
import { NO_OWNER_MESSAGE } from "@/modules/people/owner";
import { Info, ShieldAlert } from "lucide-react";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canUseVault, canViewHistory, canWriteAccess, type Viewer } from "../domain/rules";
import { isIdentityTrusted, resolveVaultEnvironment, secretsPolicy, type SecretsPolicy } from "../domain/identity-trust";

export type VaultAccess =
  | { allowed: true; viewer: User; policy: SecretsPolicy; canWrite: boolean; isAdmin: boolean }
  | { allowed: false; viewer: User | null };

export async function getVaultAccess(): Promise<VaultAccess> {
  const viewer = await getCurrentUser();
  if (!viewer || !canUseVault(viewer as Viewer)) return { allowed: false, viewer };
  // A trava é consultada a cada tela: nada de guardar o resultado.
  const policy = secretsPolicy(await resolveVaultEnvironment(db), await isIdentityTrusted());
  return { allowed: true, viewer, policy, canWrite: canWriteAccess(viewer as Viewer, null), isAdmin: canViewHistory(viewer as Viewer) };
}

export function VaultAccessDenied({ viewer }: { viewer: User | null }) {
  return viewer ? (
    <PrintersNotice title="Área restrita à equipe de TI" message="O cofre de acessos é usado por técnicos e administradores." />
  ) : (
    <PrintersNotice
      restricted={false}
      title="Conta não encontrada"
      message={NO_OWNER_MESSAGE}
    />
  );
}

/** Avisos fixos sobre o ambiente: senha bloqueada no banco real; só dados fictícios na demonstração. */
export function VaultBanner({ policy }: { policy: SecretsPolicy }) {
  if (!policy.allowed) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Senhas bloqueadas: a sessão não está válida. Saia e entre de novo para guardar ou ver senhas.
        </span>
      </p>
    );
  }
  if (policy.fictitiousOnly) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-lg border border-info/35 bg-info/10 px-3 py-2 text-xs text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        <span>Ambiente de demonstração: use somente dados fictícios. Não cadastre credenciais verdadeiras.</span>
      </p>
    );
  }
  return null;
}
