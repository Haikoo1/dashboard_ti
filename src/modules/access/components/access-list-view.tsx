// Lista de acessos: busca, filtros e paginação. Nunca traz senha nem observações; só mostra se há
// senha guardada. Abrir um acesso (a página dele) é que registra a consulta.
import { Plus, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDate } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { AccessError } from "../domain/rules";
import { listAccessCategories, listAccesses, type AccessPage } from "../queries/accesses";
import { VaultAccessDenied, VaultBanner, getVaultAccess } from "./access-gate";
import { AccessStatusBadge, SecretBadge, VisibilityBadge } from "./badges";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export async function AccessListView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getVaultAccess();
  if (!access.allowed) return <VaultAccessDenied viewer={access.viewer} />;
  const { viewer } = access;

  // Parâmetro vazio = sem filtro (o schema trata "" de status como valor inválido).
  const filters = {
    q: first(searchParams.q),
    categoryId: first(searchParams.categoria),
    status: first(searchParams.situacao) || undefined,
    page: first(searchParams.pagina),
  };
  let page: AccessPage;
  let ignored: string | null = null;
  try {
    page = await listAccesses(db, viewer.id, filters);
  } catch (e) {
    if (!(e instanceof AccessError) || e.code !== "DADOS_INVALIDOS") {
      return <PrintersNotice title="Não foi possível abrir a lista" message={e instanceof AccessError ? e.message : "Tente novamente em instantes."} />;
    }
    ignored = e.message;
    page = await listAccesses(db, viewer.id, {});
  }
  const categories = await listAccessCategories(db, viewer.id);
  // Filtros inválidos foram ignorados: os links de página e os campos partem do zero (senão a página 2 cairia no mesmo erro).
  const shown = ignored ? { q: "", categoryId: "", status: undefined } : filters;

  const query = (extra: Record<string, string | number>) => {
    const params = new URLSearchParams();
    const merged: Record<string, string> = { q: shown.q, categoria: shown.categoryId, situacao: shown.status ?? "", ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) };
    for (const [key, value] of Object.entries(merged)) if (value && !(key === "pagina" && value === "1")) params.set(key, value);
    const text = params.toString();
    return text ? `/acessos?${text}` : "/acessos";
  };
  const pageCount = Math.max(1, Math.ceil(page.total / page.pageSize));
  const filtering = Boolean(shown.q || shown.categoryId || (shown.status && shown.status !== "ATIVO"));

  return (
    <div className="space-y-4">
      <VaultBanner policy={access.policy} />
      {ignored && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Os filtros do endereço eram inválidos e foram ignorados: {ignored}
        </p>
      )}

      <form method="get" action="/acessos" className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
        <label className="min-w-[12rem] flex-1">
          <span className="mb-1.5 block text-xs font-medium text-muted">Buscar</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
              name="q"
              type="search"
              defaultValue={shown.q}
              maxLength={100}
              placeholder="Nome, endereço, usuário ou descrição"
              className="w-full rounded-lg border border-border-strong bg-surface-2 py-2 pr-3 pl-9 text-sm text-text placeholder:text-faint focus:border-gold-line focus:outline-none"
            />
          </span>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-muted">Categoria</span>
          <select
            name="categoria"
            defaultValue={shown.categoryId}
            className="rounded-lg border border-border-strong bg-surface-2 px-3 py-2 text-sm text-text focus:border-gold-line focus:outline-none"
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-muted">Situação</span>
          <select
            name="situacao"
            defaultValue={shown.status === "ARQUIVADO" ? "ARQUIVADO" : "ATIVO"}
            className="rounded-lg border border-border-strong bg-surface-2 px-3 py-2 text-sm text-text focus:border-gold-line focus:outline-none"
          >
            <option value="ATIVO">Ativos</option>
            <option value="ARQUIVADO">Arquivados</option>
          </select>
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright">
            Filtrar
          </button>
          {filtering && (
            <Link href="/acessos" className="rounded-lg px-3 py-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-text">
              Limpar
            </Link>
          )}
        </div>
        {access.canWrite && (
          <Link
            href="/acessos/novo"
            className="ml-auto inline-flex items-center gap-2 rounded-lg border border-gold-line px-3.5 py-2 text-xs font-semibold text-gold transition-colors hover:bg-gold-soft"
          >
            <Plus className="size-4" aria-hidden />
            Novo acesso
          </Link>
        )}
      </form>

      <section aria-label="Acessos encontrados" className="overflow-hidden rounded-xl border border-border bg-surface">
        {page.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <SearchX className="mx-auto size-8 text-faint" aria-hidden />
            <p className="mt-3 text-sm font-medium">{filtering ? "Nenhum acesso encontrado" : "Nenhum acesso cadastrado"}</p>
            <p className="mt-1 text-xs text-faint">
              {filtering ? "Tente outros termos ou limpe os filtros." : access.canWrite ? "Use Novo acesso para cadastrar o primeiro." : "Quando um administrador cadastrar, eles aparecem aqui."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="text-faint">
                <tr className="border-b border-border">
                  <th className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">Acesso</th>
                  <th className="px-3 py-2.5 font-medium">Categoria</th>
                  <th className="px-3 py-2.5 font-medium">Endereço</th>
                  <th className="px-3 py-2.5 font-medium">Usuário</th>
                  <th className="px-3 py-2.5 font-medium">Senha</th>
                  <th className="px-3 py-2.5 font-medium">Atualizado</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-3 first:pl-4 sm:first:pl-5">
                      {/* Sem pré-carga: abrir o acesso registra a consulta, e só quem clica deve gerar esse registro. */}
                      <Link href={`/acessos/${item.id}`} prefetch={false} className="font-medium text-text hover:text-gold">
                        {item.name}
                      </Link>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {item.status === "ARQUIVADO" && <AccessStatusBadge status={item.status} />}
                        {item.visibility === "SOMENTE_ADMIN" && <VisibilityBadge visibility={item.visibility} />}
                      </span>
                      {item.description && <p className="mt-1 max-w-xs truncate text-faint">{item.description}</p>}
                    </td>
                    <td className="px-3 py-3 text-muted">{item.category.name}</td>
                    <td className="max-w-[14rem] truncate px-3 py-3 font-mono text-muted">{item.url ?? "—"}</td>
                    <td className="px-3 py-3 text-muted">{item.username ?? "—"}</td>
                    <td className="px-3 py-3">
                      <SecretBadge hasSecret={item.hasSecret} />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-muted">{formatDate(item.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {page.total > 0 && <Pagination page={page.page} pageCount={pageCount} pageSize={page.pageSize} total={page.total} noun="acessos" href={(p) => query({ pagina: p })} />}
      </section>
    </div>
  );
}
