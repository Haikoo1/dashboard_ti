// Aba Manutenções: abertas primeiro, com as ações disponíveis.
import { Wrench } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MaintenanceStatus, PrinterStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { MAINTENANCE_STATUS_LABEL, MAINTENANCE_TYPE_LABEL, isOpenMaintenance, statusAfterClosing, statusAfterOpening } from "../domain/maintenance";
import type { MaintenanceRow } from "../queries/maintenance";
import { MaintenanceActions, OpenMaintenance } from "./maintenance-actions";

const STYLE: Record<MaintenanceStatus, string> = {
  ABERTA: "bg-warning/10 text-warning",
  EM_ANDAMENTO: "bg-gold-soft text-gold",
  CONCLUIDA: "bg-success/10 text-success",
  CANCELADA: "bg-surface-3 text-faint",
};

type Props = {
  printer: { id: number; status: PrinterStatus };
  maintenances: MaintenanceRow[];
  technicians: { id: number; name: string }[];
  viewerId: number;
};

export function PrinterMaintenances({ printer, maintenances, technicians, viewerId }: Props) {
  const openCount = maintenances.filter((m) => isOpenMaintenance(m.status)).length;
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Wrench className="size-4 text-gold" aria-hidden />
            Manutenções
          </h4>
          <p className="mt-0.5 text-[11px] text-faint">
            {maintenances.length === 0 ? "Nenhuma registrada." : `${maintenances.length} registrada(s), ${openCount} em aberto.`}
          </p>
        </div>
        {printer.status === "INATIVA" ? (
          <p className="text-[11px] text-faint">Impressora inativa: reative-a para abrir uma manutenção.</p>
        ) : (
          <OpenMaintenance printerId={printer.id} technicians={technicians} viewerId={viewerId} suggestStatus={statusAfterOpening(printer.status) !== null} />
        )}
      </header>

      <ul className="mt-4 space-y-3">
        {maintenances.map((m) => {
          const open = isOpenMaintenance(m.status);
          return (
            <li key={m.id} className="space-y-3 rounded-lg border border-border-strong bg-surface-2/40 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{MAINTENANCE_TYPE_LABEL[m.type]}</span>
                <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-medium", STYLE[m.status])}>{MAINTENANCE_STATUS_LABEL[m.status]}</span>
              </div>
              <p className="text-[11px] text-faint">
                Aberta em {formatDateTime(m.openedAt)}
                {m.closedAt && ` · ${MAINTENANCE_STATUS_LABEL[m.status]} em ${formatDateTime(m.closedAt)}`} · Técnico: {m.technician.name}
              </p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Item label="Problema" value={m.problem} />
                <Item label="Diagnóstico" value={m.diagnosis} />
                <Item label="Solução" value={m.solution} />
                <Item label="Observações" value={m.notes} />
                {m.status === "CANCELADA" && <Item label="Motivo do cancelamento" value={m.events[0]?.reason ?? null} />}
              </dl>
              <MaintenanceActions
                open={open}
                technicians={technicians}
                suggestReactivate={open && statusAfterClosing(printer.status, openCount - 1) !== null}
                maintenance={{
                  id: m.id, type: m.type, status: m.status, problem: m.problem, diagnosis: m.diagnosis, solution: m.solution,
                  notes: m.notes, technician: m.technician, updatedAt: m.updatedAt.toISOString(),
                }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-xs break-words whitespace-pre-line text-text">{value}</dd>
    </div>
  );
}
