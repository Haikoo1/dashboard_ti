// Lista de modelos de suprimento, montada no servidor.
import { Plus } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { tonerColorLabel } from "@/modules/printers/domain/labels";
import { SUPPLY_TYPE_LABEL } from "../domain/labels";
import { SUPPLY_PAGE_SIZE, parseSupplyFilters, supplyFiltersToQuery } from "../domain/list-filters";
import { canRegisterSupplies } from "../domain/rules";
import { stockSituation } from "../domain/stock";
import { getManufacturerChoices, listSupplies } from "../queries/catalog";
import { SituationBadge } from "./situation-badge";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";
import { SupplyFiltersBar } from "./supply-filters-bar";

type SearchParams = Record<string, string | string[] | undefined>;

export async function SupplyListView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const filters = parseSupplyFilters(searchParams);
  const [list, manufacturers] = await Promise.all([listSupplies(db, filters), getManufacturerChoices(db)]);

  return (
    <>
      {canRegisterSupplies(access.viewer.role) && (
        <div className="flex justify-end">
          <Link href="/toners/modelos/novo" className="inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg hover:bg-gold-bright">
            <Plus className="size-4" aria-hidden />
            Novo suprimento
          </Link>
        </div>
      )}
      <SupplyFiltersBar key={filters.q} filters={filters} manufacturers={manufacturers} />
      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        {list.total === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-faint">Nenhum suprimento encontrado com esses filtros.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-xs">
                <thead className="text-faint">
                  <tr className="border-b border-border">
                    {["Nome", "Fabricante", "Código", "Tipo", "Cor", "Modelos compatíveis", "Saldo", "Situação"].map((h) => (
                      <th key={h} className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((s) => (
                    <tr key={s.id} className={cn("border-b border-border/60 last:border-0", !s.active && "opacity-55")}>
                      <td className="px-3 py-2.5 pl-4 font-medium sm:pl-5">
                        <Link href={`/toners/modelos/${s.id}`} className="text-text hover:text-gold">
                          {s.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{s.manufacturer.name}</td>
                      <td className="px-3 py-2.5 font-mono text-muted">{s.code}</td>
                      <td className="px-3 py-2.5 text-muted">{SUPPLY_TYPE_LABEL[s.type]}</td>
                      <td className="px-3 py-2.5 text-muted">{tonerColorLabel(s.color)}</td>
                      <td className="px-3 py-2.5 text-muted">{s._count.printers}</td>
                      <td className="px-3 py-2.5 text-text">{(s.stock?.quantity ?? 0).toLocaleString("pt-BR")}</td>
                      <td className="px-3 py-2.5">
                        <SituationBadge situation={stockSituation({ active: s.active, quantity: s.stock?.quantity ?? 0, minimum: s.stock?.minimum ?? 0 })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={list.page}
              pageCount={list.pages}
              pageSize={SUPPLY_PAGE_SIZE}
              total={list.total}
              noun="suprimentos"
              href={(page) => `/toners/modelos${supplyFiltersToQuery({ ...filters, page })}`}
            />
          </>
        )}
      </section>
    </>
  );
}
