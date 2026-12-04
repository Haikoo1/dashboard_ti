// Lista de instalações, montada no servidor.
import { Plus } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { INSTALLATION_PAGE_SIZE, installationFiltersToQuery, parseInstallationFilters } from "../domain/installation-filters";
import { canRegisterSupplies } from "../domain/rules";
import { getInstalledPrinters, listInstallations } from "../queries/installations";
import { InstallationFiltersBar } from "./installation-filters-bar";
import { InstallationTable } from "./installation-table";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";

type SearchParams = Record<string, string | string[] | undefined>;

export async function InstallationsView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const filters = parseInstallationFilters(searchParams);
  const [list, printers] = await Promise.all([listInstallations(db, filters), getInstalledPrinters(db)]);

  return (
    <>
      <div className="flex justify-end">
        <Link href="/toners/instalacoes/nova" className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
          <Plus className="size-4" aria-hidden />
          Registrar instalação
        </Link>
      </div>
      <InstallationFiltersBar key={filters.q} filters={filters} printers={printers} />
      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        {list.total === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-faint">Nenhuma instalação encontrada.</p>
        ) : (
          <>
            <InstallationTable items={list.items} canVoid={canRegisterSupplies(access.viewer.role)} />
            <Pagination
              page={list.page}
              pageCount={list.pages}
              pageSize={INSTALLATION_PAGE_SIZE}
              total={list.total}
              noun="instalações"
              href={(page) => `/toners/instalacoes${installationFiltersToQuery({ ...filters, page })}`}
            />
          </>
        )}
      </section>
    </>
  );
}
