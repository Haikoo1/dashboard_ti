// Saldos por suprimento, montados no servidor.
import Link from "next/link";
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { SUPPLY_TYPE_LABEL } from "../domain/labels";
import { SUPPLY_PAGE_SIZE } from "../domain/list-filters";
import { STOCK_SITUATION_LABEL, stockSituation, unitLabel } from "../domain/stock";
import { STOCK_SITUATION_FILTERS, parseStockFilters, stockFiltersToQuery } from "../domain/stock-filters";
import { getManufacturerChoices } from "../queries/catalog";
import { countStockSituations, listStock } from "../queries/stock";
import { SituationBadge } from "./situation-badge";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";
import { SupplyFiltersBar } from "./supply-filters-bar";

type SearchParams = Record<string, string | string[] | undefined>;

const CARDS = ["DISPONIVEL", "BAIXO", "SEM_ESTOQUE", "INATIVO"] as const;

export async function StockView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const filters = parseStockFilters(searchParams);
  const [list, counts, manufacturers] = await Promise.all([listStock(db, filters), countStockSituations(db), getManufacturerChoices(db)]);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CARDS.map((situation, i) => {
          const value = STOCK_SITUATION_FILTERS[i];
          const active = filters.situation === value;
          return (
            <Link
              key={situation}
              href={`/toners/estoque${stockFiltersToQuery({ ...filters, situation: active ? null : value, page: 1 })}`}
              aria-current={active ? "true" : undefined}
              className={cn("rounded-xl border bg-surface p-4 transition-colors hover:border-gold-line", active ? "border-gold" : "border-border")}
            >
              <p className="text-[11px] text-faint">{STOCK_SITUATION_LABEL[situation]}</p>
              <p className="mt-1 text-2xl font-semibold text-text">{counts[situation].toLocaleString("pt-BR")}</p>
            </Link>
          );
        })}
      </div>
      <SupplyFiltersBar key={filters.q} filters={filters} manufacturers={manufacturers} />
      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        {list.total === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-faint">Nenhum suprimento encontrado com esses filtros.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="text-faint">
                  <tr className="border-b border-border">
                    {["Nome", "Fabricante e código", "Tipo", "Saldo", "Mínimo", "Local", "Última movimentação", "Situação"].map((h) => (
                      <th key={h} className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((s) => (
                    <tr key={s.id} className={cn("border-b border-border/60 last:border-0", !s.supply.active && "opacity-55")}>
                      <td className="px-3 py-2.5 pl-4 font-medium sm:pl-5">
                        <Link href={`/toners/modelos/${s.supplyId}`} className="text-text hover:text-gold">
                          {s.supply.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-muted">
                        {s.supply.manufacturer.name} <span className="font-mono">{s.supply.code}</span>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{SUPPLY_TYPE_LABEL[s.supply.type]}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-text">
                        {s.quantity.toLocaleString("pt-BR")} <span className="text-faint">{unitLabel(s.unit, s.quantity)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{s.minimum.toLocaleString("pt-BR")}</td>
                      <td className="px-3 py-2.5 text-muted">{s.location ?? "—"}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted">{s.lastMovementAt ? formatDateTime(s.lastMovementAt) : "—"}</td>
                      <td className="px-3 py-2.5">
                        <SituationBadge situation={stockSituation({ active: s.supply.active, quantity: s.quantity, minimum: s.minimum })} />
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
              href={(page) => `/toners/estoque${stockFiltersToQuery({ ...filters, page })}`}
            />
          </>
        )}
      </section>
    </>
  );
}
