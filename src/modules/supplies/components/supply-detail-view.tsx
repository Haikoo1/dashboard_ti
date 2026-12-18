// Página de um modelo de suprimento, montada no servidor.
import { ArrowLeft, CircleCheck, Pencil } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { StatusBadge } from "@/modules/people/components/panel-parts";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { deleteSupplyAction } from "@/modules/printers/actions";
import { DeleteDialog } from "@/modules/printers/components/delete-dialog";
import { TECHNOLOGY_LABEL, tonerColorLabel } from "@/modules/printers/domain/labels";
import { describeChanges } from "../domain/events";
import { SUPPLY_EVENT_LABEL, SUPPLY_ORIGIN_LABEL, SUPPLY_TYPE_LABEL } from "../domain/labels";
import { canRegisterSupplies } from "../domain/rules";
import { parseMovementFilters } from "../domain/movement-filters";
import { getPrinterModelChoices, getSupplyDetail } from "../queries/catalog";
import { getSupplyInstallations } from "../queries/installations";
import { listMovements } from "../queries/movements";
import { SupplyKnowledge } from "@/modules/knowledge/components/equipment-knowledge";
import { InstallationTable } from "./installation-table";
import { MovementTable } from "./movement-table";
import { StockPanel } from "./stock-panel";
import { SuppliesAccessDenied, getSuppliesAccess } from "./supplies-access";
import { SupplyCompatibility } from "./supply-compatibility";

export async function SupplyDetailView({ id, saved }: { id: string; saved: boolean }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getSuppliesAccess();
  if (!access.allowed) return <SuppliesAccessDenied viewer={access.viewer} />;

  const supply = /^\d{1,9}$/.test(id) ? await getSupplyDetail(db, Number(id)) : null;
  if (!supply) return <PrintersNotice title="Suprimento não encontrado" message="Confira o endereço ou volte à lista de modelos." />;
  const canEdit = supply.excludedAt === null && canRegisterSupplies(access.viewer.role);
  const choices = canEdit ? await getPrinterModelChoices(db) : [];
  const movements = await listMovements(db, parseMovementFilters({ suprimento: String(supply.id) }), 10);
  const installations = await getSupplyInstallations(db, supply.id);

  return (
    <>
      <Link href="/toners/modelos" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" aria-hidden />
        Voltar aos modelos
      </Link>
      {saved && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Suprimento salvo.
        </p>
      )}

      {supply.excludedAt !== null && (
        <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
          Toner excluído. Só consulta do histórico.
        </p>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2.5 text-base font-semibold break-words">
            {supply.name}
            <StatusBadge active={supply.active} />
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {supply.manufacturer.name} {supply.code} · {SUPPLY_TYPE_LABEL[supply.type]}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/toners/modelos/${supply.id}/editar`} className="inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-text hover:border-gold-line">
            <Pencil className="size-3.5" aria-hidden />
            Editar
          </Link>
            <DeleteDialog id={supply.id} name={supply.name} action={deleteSupplyAction} labelled />
          </div>
        )}
      </header>

      <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
        <h4 className="mb-4 text-sm font-semibold">Características</h4>
        <dl className="grid gap-x-4 gap-y-3.5 sm:grid-cols-3">
          <Info label="Cor">{supply.color && tonerColorLabel(supply.color)}</Info>
          <Info label="Tecnologia">{supply.technology && TECHNOLOGY_LABEL[supply.technology]}</Info>
          <Info label="Original ou compatível">{supply.origin && SUPPLY_ORIGIN_LABEL[supply.origin]}</Info>
          <Info label="Rendimento estimado">{supply.yieldPages && `${supply.yieldPages.toLocaleString("pt-BR")} páginas`}</Info>
          <Info label="Capacidade">{supply.capacity}</Info>
          <Info label="Descrição">{supply.description}</Info>
          <Info label="Observações" wide>
            {supply.notes}
          </Info>
        </dl>
      </section>

      <StockPanel supply={supply} canEdit={canEdit} />

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
          <h4 className="text-sm font-semibold">Últimas movimentações</h4>
          {movements.total > 0 && (
            <Link href={`/toners/movimentacoes?suprimento=${supply.id}`} className="text-xs text-muted hover:text-gold">
              Ver histórico completo ({movements.total})
            </Link>
          )}
        </header>
        {movements.total === 0 ? (
          <p className="px-6 pb-6 text-center text-xs text-faint">Nenhuma movimentação registrada.</p>
        ) : (
          <MovementTable items={movements.items} canUndo={canEdit} showSupply={false} />
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <header className="p-4 sm:px-5">
          <h4 className="text-sm font-semibold">Instalações</h4>
          {installations.total > installations.items.length && (
            <p className="mt-0.5 text-[11px] text-faint">
              As {installations.items.length} mais recentes de {installations.total}.
            </p>
          )}
        </header>
        {installations.total === 0 ? (
          <p className="px-6 pb-6 text-center text-xs text-faint">Nenhuma instalação registrada.</p>
        ) : (
          <InstallationTable items={installations.items} canVoid={canEdit} />
        )}
      </section>

      <SupplyCompatibility supply={supply} choices={choices} canEdit={canEdit} />
      <SupplyKnowledge viewer={access.viewer} supply={supply} />

      <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
        <h4 className="text-sm font-semibold">Histórico do cadastro</h4>
        {supply.events.length === 0 ? (
          <p className="py-6 text-center text-xs text-faint">Sem histórico registrado: o cadastro é anterior a este controle.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {supply.events.map((e) => (
              <li key={e.id} className="py-3">
                <p className="text-xs font-medium text-text">{SUPPLY_EVENT_LABEL[e.type]}</p>
                <p className="mt-0.5 text-[11px] text-faint">
                  {formatDateTime(e.createdAt)} · {e.actor.name}
                </p>
                {describeChanges(e.changes).map((c) => (
                  <p key={c.label} className="mt-1 text-[11px] break-words whitespace-pre-line text-muted">
                    {c.label}: {c.from} → <span className="text-text">{c.to}</span>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[11px] text-faint">
        Cadastrado em {formatDateTime(supply.createdAt)} · Última atualização em {formatDateTime(supply.updatedAt)}
      </p>
    </>
  );
}

function Info({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-3")}>
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className={cn("mt-0.5 text-sm break-words whitespace-pre-line", children ? "text-text" : "text-faint")}>{children || "Não informado"}</dd>
    </div>
  );
}
