// Registro e histórico de movimentações, montados no servidor.
import { connection } from "next/server";
import { Pagination } from "@/components/ui/pagination";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { MOVEMENT_PAGE_SIZE, movementFiltersToQuery, parseMovementFilters } from "../domain/movement-filters";
import { canRegisterSupplies } from "../domain/rules";
import { getMovementFilterChoices, getMovementSupplyChoices, listMovements } from "../queries/movements";
import { MovementFiltersBar } from "./movement-filters-bar";
import { MovementTable } from "./movement-table";
import { MovementsToolbar } from "./movements-toolbar";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";

type SearchParams = Record<string, string | string[] | undefined>;

export async function MovementsView({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const filters = parseMovementFilters(searchParams);
  const [list, choices, supplies] = await Promise.all([listMovements(db, filters), getMovementFilterChoices(db), getMovementSupplyChoices(db)]);
  const isAdmin = canRegisterSupplies(access.viewer.role);

  return (
    <>
      <MovementsToolbar supplies={supplies} canAdjust={isAdmin} />
      <MovementFiltersBar key={`${filters.q}|${filters.ticket}`} filters={filters} choices={choices} />
      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        {list.total === 0 ? (
          <p className="px-6 py-12 text-center text-xs text-faint">Nenhuma movimentação encontrada.</p>
        ) : (
          <>
            <MovementTable items={list.items} canUndo={isAdmin} />
            <Pagination
              page={list.page}
              pageCount={list.pages}
              pageSize={MOVEMENT_PAGE_SIZE}
              total={list.total}
              noun="movimentações"
              href={(page) => `/toners/movimentacoes${movementFiltersToQuery({ ...filters, page })}`}
            />
          </>
        )}
      </section>
    </>
  );
}
