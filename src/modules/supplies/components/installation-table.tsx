"use client";

// Instalações: situação de cada uma, troca e anulação (administradores).
import { Ban, Repeat } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { cn } from "@/lib/cn";
import { formatDate } from "@/modules/dashboard/domain/format";
import { Notice } from "@/modules/people/components/panel-parts";
import { tonerColorLabel } from "@/modules/printers/domain/labels";
import { voidInstallationAction } from "../actions";
import { REMOVAL_DESTINATION_LABEL, REMOVAL_REASON_LABEL } from "../domain/installation";
import { SUPPLY_TYPE_LABEL } from "../domain/labels";
import type { InstallationRow } from "../queries/installations";

const iconButton = "rounded-md p-1.5 text-faint hover:bg-surface-3 hover:text-text";

export function InstallationTable({ items, canVoid, showPrinter = true }: { items: InstallationRow[]; canVoid: boolean; showPrinter?: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const head = [...(showPrinter ? ["Impressora"] : []), "Suprimento", "Qtd.", "Instalado em", "Responsável", "Situação", "Observações"];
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
            {items.map((i) => {
              const current = !i.removedAt && !i.voidedAt;
              return (
                <tr key={i.id} className={cn("border-b border-border/60 align-top last:border-0", i.voidedAt && "opacity-55")}>
                  {showPrinter && (
                    <td className="px-3 py-2.5 pl-4 sm:pl-5">
                      <Link href={`/impressoras/${i.printer.id}?aba=suprimentos`} className="font-medium text-text hover:text-gold">
                        {i.printer.name}
                      </Link>
                      <span className="block text-[11px] text-faint">{i.sector.name}</span>
                    </td>
                  )}
                  <td className="px-3 py-2.5 first:pl-4 sm:first:pl-5">
                    <Link href={`/toners/modelos/${i.supply.id}`} className="font-medium text-text hover:text-gold">
                      {i.supply.name}
                    </Link>
                    <span className="block text-[11px] text-faint">
                      {SUPPLY_TYPE_LABEL[i.supply.type]}
                      {i.supply.color ? ` · ${tonerColorLabel(i.supply.color)}` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-text">{i.quantity}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted">{formatDate(i.installedAt)}</td>
                  <td className="px-3 py-2.5 text-muted">{i.technician.name}</td>
                  <td className="max-w-56 px-3 py-2.5 break-words text-muted">
                    {current && <span className="font-medium text-success">Instalado</span>}
                    {i.removedAt && (
                      <>
                        <span className="text-text">Retirado em {formatDate(i.removedAt)}</span>
                        <span className="block text-[11px]">
                          {i.removalReason && REMOVAL_REASON_LABEL[i.removalReason]} · {i.removalDestination && REMOVAL_DESTINATION_LABEL[i.removalDestination]}
                          {i.removedBy && ` · por ${i.removedBy.name}`}
                        </span>
                      </>
                    )}
                    {i.voidedAt && (
                      <>
                        <span className="text-danger">Anulada em {formatDate(i.voidedAt)}</span>
                        <span className="block text-[11px]">
                          {i.voidReason}
                          {i.voidedBy && ` · por ${i.voidedBy.name}`}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="max-w-56 px-3 py-2.5 break-words whitespace-pre-line text-muted">
                    {i.ticket && (
                      <Link href={`/prs/${i.ticket.number}`} className="block hover:text-gold">
                        {i.ticket.number}
                      </Link>
                    )}
                    {i.notes && <p>{i.notes}</p>}
                    {i.removalNotes && <p className="text-faint">Retirada: {i.removalNotes}</p>}
                    {!(i.ticket || i.notes || i.removalNotes) && "—"}
                  </td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap sm:pr-5">
                    {current && (
                      <>
                        <Link href={`/toners/instalacoes/nova?impressora=${i.printer.id}&retirar=${i.id}`} aria-label={`Trocar ${i.supply.name} em ${i.printer.name}`} title="Trocar" className={cn(iconButton, "inline-block")}>
                          <Repeat className="size-3.5" />
                        </Link>
                        {canVoid && <VoidDialog installation={i} onSuccess={setNotice} />}
                      </>
                    )}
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

function VoidDialog({ installation, onSuccess }: { installation: InstallationRow; onSuccess: (message: string) => void }) {
  return (
    <FormDialog
      title="Anular instalação"
      trigger={{ className: iconButton, ariaLabel: `Anular instalação de ${installation.supply.name} em ${installation.printer.name}`, content: <Ban className="size-3.5" /> }}
      action={voidInstallationAction}
      submitLabel="Anular instalação"
      onSuccess={onSuccess}
    >
      {({ errorField, values }) => (
        <div key={JSON.stringify(values)} className="space-y-4 text-left whitespace-normal">
          <input type="hidden" name="installationId" value={installation.id} />
          <p className="text-xs text-muted">
            Use só para registro feito errado. A saída de {installation.supply.name} (quantidade {installation.quantity}) é estornada. Se foi uma troca, o item anterior volta a constar instalado. A anulação não pode ser desfeita.
          </p>
          <Field label="Justificativa" invalid={errorField === "reason"}>
            <textarea name="reason" rows={3} required autoFocus maxLength={5000} defaultValue={values?.reason} className={`${inputClass} resize-y`} />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
