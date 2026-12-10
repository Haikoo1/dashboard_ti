// Tela de um acesso. Abrir esta página REGISTRA a consulta (decisão D5): por isso ela só é montada a
// pedido (sem pré-carga) e nunca vem de cache. A senha NÃO está aqui: ela só é pedida ao servidor pelo
// painel da senha, quando alguém clica.
import { ExternalLink, History, Pencil } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { AccessError } from "../domain/rules";
import { toHref } from "../domain/schemas";
import { openAccess } from "../service/view-service";
import { VaultAccessDenied, VaultBanner, getVaultAccess } from "./access-gate";
import { AccessStatusActions } from "./access-status-actions";
import { AccessStatusBadge, VisibilityBadge } from "./badges";
import { CopyUsername } from "./copy-username";
import { ClearSecretDialog, SetSecretDialog } from "./secret-admin";
import { SecretPanel } from "./secret-panel";

export async function AccessDetailView({ id, saved }: { id: string; saved?: boolean }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getVaultAccess();
  if (!access.allowed) return <VaultAccessDenied viewer={access.viewer} />;

  const numeric = /^[0-9]{1,10}$/.test(id) ? Number(id) : 0;
  // Endereço malformado: nem chega ao servidor (não gera registro de tentativa negada à toa).
  if (numeric === 0) return <PrintersNotice title="Acesso não encontrado" message="Confira o endereço ou volte à lista de acessos." />;
  let detail: Awaited<ReturnType<typeof openAccess>>;
  try {
    detail = await openAccess(db, access.viewer.id, { id: numeric });
  } catch (e) {
    // Quem não pode ver o acesso recebe a mesma resposta de um endereço que não existe.
    if (e instanceof AccessError && (e.code === "ACESSO_INEXISTENTE" || e.code === "DADOS_INVALIDOS")) {
      return <PrintersNotice title="Acesso não encontrado" message="Confira o endereço ou volte à lista de acessos." />;
    }
    return <PrintersNotice title="Não foi possível abrir o acesso" message={e instanceof AccessError ? e.message : "Tente novamente em instantes."} />;
  }

  const archived = detail.status === "ARQUIVADO";
  const href = detail.url ? toHref(detail.url) : null;
  const updatedAt = detail.updatedAt.toISOString();
  const secretLabel = detail.secretUpdatedAt ? `Guardada ou trocada em ${formatDateTime(detail.secretUpdatedAt)}${detail.secretUpdatedBy ? ` por ${detail.secretUpdatedBy.name}` : ""}.` : null;

  return (
    <div className="space-y-4">
      <VaultBanner policy={access.policy} />
      {saved && (
        <p role="status" className="rounded-lg border border-success/35 bg-success/10 px-3 py-2 text-xs text-success">
          Acesso salvo.
        </p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold break-words">{detail.name}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <AccessStatusBadge status={detail.status} />
            <VisibilityBadge visibility={detail.visibility} />
            <span className="text-xs text-faint">{detail.category.name}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {access.isAdmin && (
            <Link
              prefetch={false}
              href={`/acessos/historico?acesso=${detail.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-text"
            >
              <History className="size-4" aria-hidden />
              Histórico
            </Link>
          )}
          {access.canWrite && (
            // Sem pré-carga: abrir a edição também registra a consulta (a ordem connection() -> cookies na página é o que a protege).
            <Link
              prefetch={false}
              href={`/acessos/${detail.id}/editar`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gold-line px-3 py-2 text-xs font-semibold text-gold transition-colors hover:bg-gold-soft"
            >
              <Pencil className="size-4" aria-hidden />
              Editar
            </Link>
          )}
          {access.canWrite && <AccessStatusActions id={detail.id} expectedUpdatedAt={updatedAt} archived={archived} />}
        </div>
      </header>

      <section aria-label="Dados do acesso" className="rounded-xl border border-border bg-surface p-4 sm:p-5">
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-faint">Endereço</dt>
            <dd className="mt-1 break-all">
              {detail.url ? (
                href ? (
                  // Sempre o endereço já validado (toHref), nunca o texto cru: evita javascript:, data: e afins.
                  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs text-gold hover:underline">
                    {detail.url}
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                    <span className="sr-only">(abre em outra aba)</span>
                  </a>
                ) : (
                  <span className="font-mono text-xs text-muted">{detail.url}</span>
                )
              ) : (
                <span className="text-faint">—</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-faint">Usuário / login</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              {detail.username ? (
                <>
                  <span className="font-mono text-xs break-all">{detail.username}</span>
                  <CopyUsername text={detail.username} />
                </>
              ) : (
                <span className="text-faint">—</span>
              )}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-faint">Descrição</dt>
            <dd className="mt-1 break-words text-muted">{detail.description ?? "—"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-faint">Observações</dt>
            <dd className="mt-1 text-xs break-words whitespace-pre-wrap text-muted">{detail.notes ?? "—"}</dd>
          </div>
        </dl>
      </section>

      {/* A chave muda quando a senha é trocada: o que estava na tela some junto. */}
      <SecretPanel
        key={detail.secretUpdatedAt?.toISOString() ?? "sem-senha"}
        accessId={detail.id}
        hasSecret={detail.hasSecret}
        archived={archived}
        vaultAllowed={access.policy.allowed}
        updatedLabel={secretLabel}
        admin={
          access.canWrite && access.policy.allowed && !archived ? (
            <>
              <SetSecretDialog accessId={detail.id} replacing={detail.hasSecret} />
              {detail.hasSecret && <ClearSecretDialog accessId={detail.id} />}
            </>
          ) : access.canWrite && detail.hasSecret ? (
            <ClearSecretDialog accessId={detail.id} />
          ) : undefined
        }
      />

      <p className="text-[11px] text-faint">
        Cadastrado por {detail.createdBy.name} em {formatDateTime(detail.createdAt)} · atualizado por {detail.updatedBy.name} em {formatDateTime(detail.updatedAt)}
        {archived && detail.archivedBy && detail.archivedAt ? ` · arquivado por ${detail.archivedBy.name} em ${formatDateTime(detail.archivedAt)}` : ""}
      </p>
    </div>
  );
}
