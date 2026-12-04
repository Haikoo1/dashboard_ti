"use client";

// Linhas do histórico de movimentações, com o estorno (administradores).
import { Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { Notice } from "@/modules/people/components/panel-parts";
import { reverseMovementAction } from "../actions";
import { DISCARD_REASON_LABEL, MOVEMENT_LABEL, canReverse } from "../domain/movements";
import type { MovementRow } from "../queries/movements";

export function MovementTable({ items, canUndo, showSupply = true }: { items: MovementRow[]; canUndo: boolean; showSupply?: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const head = ["Data", ...(showSupply ? ["Suprimento"] : []), "Movimentação", "Quantidade", "Saldo", "Responsável", "Detalhes"];
  return (
    <>
      {notice && <Notice message={notice} onClose={() => setNotice(null)} />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="text-faint">
            <tr className="border-b border-border">
              {head.map((h) => (
                <th key={h} className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">
                  {h}
                </th>
              ))}
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {items.map((m) => {
              const entry = m.balanceAfter > m.balanceBefore;
              return (
                <tr key={m.id} className="border-b border-border/60 align-top last:border-0">
                  <td className="px-3 py-2.5 pl-4 whitespace-nowrap text-muted sm:pl-5">
                    {formatDateTime(m.createdAt)}
                    <span className="block text-[11px] text-faint">nº {m.id}</span>
                  </td>
                  {showSupply && (
                    <td className="px-3 py-2.5">
                      <Link href={`/toners/modelos/${m.supply.id}`} className="font-medium text-text hover:text-gold">
                        {m.supply.name}
                      </Link>
                      <span className="block text-[11px] text-faint">
                        {m.supply.manufacturer.name} {m.supply.code}
                      </span>
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-text">
                    {MOVEMENT_LABEL[m.type]}
                    {m.reversedBy && <span className="block text-[11px] text-warning">estornada pela nº {m.reversedBy.id}</span>}
                    {m.reversesId && <span className="block text-[11px] text-faint">estorno da nº {m.reversesId}</span>}
                  </td>
                  <td className={cn("px-3 py-2.5 font-semibold whitespace-nowrap", entry ? "text-success" : "text-danger")}>
                    {entry ? "+" : "−"}
                    {m.quantity.toLocaleString("pt-BR")}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted">
                    {m.balanceBefore} → <span className="text-text">{m.balanceAfter}</span>
                  </td>
                  <td className="px-3 py-2.5 text-muted">{m.actor.name}</td>
                  <td className="max-w-64 px-3 py-2.5 break-words whitespace-pre-line text-muted">
                    {m.discardReason && <p>Motivo: {DISCARD_REASON_LABEL[m.discardReason]}</p>}
                    {m.destination && <p>Destino: {m.destination}</p>}
                    {m.printer && (
                      <p>
                        <Link href={`/impressoras/${m.printer.id}`} className="hover:text-gold">
                          {m.printer.name}
                        </Link>
                        {m.sector && ` · ${m.sector.name}`}
                      </p>
                    )}
                    {m.ticket && (
                      <p>
                        <Link href={`/prs/${m.ticket.number}`} className="hover:text-gold">
                          {m.ticket.number}
                        </Link>
                      </p>
                    )}
                    {m.reason && <p>{m.reason}</p>}
                    {m.notes && <p className="text-faint">{m.notes}</p>}
                    {!(m.discardReason || m.destination || m.printer || m.ticket || m.reason || m.notes) && "—"}
                  </td>
                  <td className="py-2 pr-4 text-right sm:pr-5">
                    {canUndo && !m.reversedBy && canReverse(m) && <ReverseDialog movement={m} onSuccess={setNotice} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ReverseDialog({ movement, onSuccess }: { movement: MovementRow; onSuccess: (message: string) => void }) {
  return (
    <FormDialog
      title={`Estornar movimentação nº ${movement.id}`}
      trigger={{ className: "rounded-md p-1.5 text-faint hover:bg-surface-3 hover:text-text", ariaLabel: `Estornar movimentação ${movement.id}`, content: <Undo2 className="size-3.5" /> }}
      action={reverseMovementAction}
      submitLabel="Estornar"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <div key={JSON.stringify(values)} className="space-y-4">
          <input type="hidden" name="movementId" value={movement.id} />
          <p className="text-xs text-muted">
            {MOVEMENT_LABEL[movement.type]} de {movement.quantity} em {movement.supply.name}. O estorno cria a movimentação inversa; a original continua no histórico e o estorno não pode ser desfeito.
          </p>
          <Field label="Justificativa" invalid={errorField === "reason"}>
            <textarea name="reason" rows={3} required autoFocus maxLength={5000} defaultValue={values?.reason} className={`${inputClass} resize-y`} />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
