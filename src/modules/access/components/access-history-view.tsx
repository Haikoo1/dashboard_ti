// Histórico de auditoria do cofre (somente administrador). Mostra quem fez o quê e quando; os
// registros nunca guardam senha, valor de campo nem texto cifrado: só o tipo do evento e os NOMES
// dos campos alterados. Paginação por cursor: o histórico só cresce.
import { ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { AccessError, CHANGE_LABEL, DENIAL_LABEL, EVENT_LABEL } from "../domain/rules";
import { EVENT_TYPES } from "../domain/schemas";
import { listAccessHistory, type AccessHistoryPage } from "../queries/history";
import { VaultAccessDenied, getVaultAccess } from "./access-gate";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export async function AccessHistoryView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getVaultAccess();
  if (!access.allowed) return <VaultAccessDenied viewer={access.viewer} />;
  if (!access.isAdmin) {
    return <PrintersNotice title="Histórico restrito a administradores" message="Só o administrador vê quem abriu, copiou ou alterou cada acesso." />;
  }

  const filters = { type: first(searchParams.tipo), accessId: first(searchParams.acesso), cursor: first(searchParams.antes) };
  let page: AccessHistoryPage;
  let ignored: string | null = null;
  try {
    page = await listAccessHistory(db, access.viewer.id, filters);
  } catch (e) {
    if (!(e instanceof AccessError) || e.code !== "DADOS_INVALIDOS") {
      return <PrintersNotice title="Não foi possível abrir o histórico" message={e instanceof AccessError ? e.message : "Tente novamente em instantes."} />;
    }
    ignored = e.message;
    page = await listAccessHistory(db, access.viewer.id, {});
  }

  // Filtros inválidos foram ignorados: os links partem do zero (senão "mais antigos" cairia no mesmo erro).
  const shown = ignored ? { type: "", accessId: "", cursor: "" } : filters;
  const link = (extra: Record<string, string>) => {
    const params = new URLSearchParams();
    const merged = { tipo: shown.type, acesso: shown.accessId, ...extra };
    for (const [key, value] of Object.entries(merged)) if (value) params.set(key, value);
    const text = params.toString();
    return text ? `/acessos/historico?${text}` : "/acessos/historico";
  };

  return (
    <div className="space-y-4">
      {ignored && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Os filtros do endereço eram inválidos e foram ignorados: {ignored}
        </p>
      )}
      <p className="flex items-start gap-2 text-xs text-faint">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
        <span>Registro permanente. Nunca guarda a senha nem os valores alterados: só quem fez, o quê e quando.</span>
      </p>

      <form method="get" action="/acessos/historico" className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
        <label>
          <span className="mb-1.5 block text-xs font-medium text-muted">Evento</span>
          <select
            name="tipo"
            defaultValue={shown.type}
            className="rounded-lg border border-border-strong bg-surface-2 px-3 py-2 text-sm text-text focus:border-gold-line focus:outline-none"
          >
            <option value="">Todos</option>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {EVENT_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-muted">Acesso (número)</span>
          <input
            name="acesso"
            inputMode="numeric"
            defaultValue={shown.accessId}
            maxLength={10}
            className="w-28 rounded-lg border border-border-strong bg-surface-2 px-3 py-2 text-sm text-text focus:border-gold-line focus:outline-none"
          />
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright">
            Filtrar
          </button>
          {(shown.type || shown.accessId) && (
            <Link href="/acessos/historico" className="rounded-lg px-3 py-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text">
              Limpar
            </Link>
          )}
        </div>
      </form>

      <section aria-label="Eventos" className="overflow-hidden rounded-xl border border-border bg-surface">
        {page.items.length === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-faint">Nenhum evento encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="text-faint">
                <tr className="border-b border-border">
                  <th className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">Quando</th>
                  <th className="px-3 py-2.5 font-medium">Quem</th>
                  <th className="px-3 py-2.5 font-medium">Evento</th>
                  <th className="px-3 py-2.5 font-medium">Acesso</th>
                  <th className="px-3 py-2.5 font-medium">Detalhe</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((e) => (
                  <tr key={e.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted first:pl-4 sm:first:pl-5">{formatDateTime(e.createdAt)}</td>
                    <td className="px-3 py-2.5 text-muted">{e.actor?.name ?? "—"}</td>
                    <td className={e.type === "ACESSO_NEGADO" ? "px-3 py-2.5 font-medium text-danger" : "px-3 py-2.5 font-medium text-text"}>{EVENT_LABEL[e.type]}</td>
                    <td className="px-3 py-2.5 text-muted">
                      {e.access ? (
                        <Link href={`/acessos/${e.access.id}`} prefetch={false} className="hover:text-gold">
                          {e.access.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-faint">
                      {e.changes && e.changes.length > 0
                        ? `Campos: ${e.changes.map((c) => CHANGE_LABEL[c] ?? c).join(", ")}`
                        : e.reason
                          ? (DENIAL_LABEL[e.reason] ?? e.reason)
                          : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page.nextCursor !== null || shown.cursor) && (
          <nav aria-label="Paginação" className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs sm:px-5">
            {shown.cursor ? (
              <Link href={link({})} className="text-muted hover:text-text">
                Voltar aos mais recentes
              </Link>
            ) : (
              <span />
            )}
            {page.nextCursor !== null && (
              <Link href={link({ antes: String(page.nextCursor) })} className="inline-flex items-center gap-1.5 font-medium text-gold hover:underline">
                Eventos mais antigos
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
