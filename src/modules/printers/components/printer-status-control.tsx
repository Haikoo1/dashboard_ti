"use client";

// Troca de status. Mostra só as transições que o usuário pode fazer; o service
// confere de novo. O diálogo continua montado para o aviso não se perder.
import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import type { PrinterStatus } from "@/generated/prisma/enums";
import { Field, FormDialog, inputClass } from "@/components/ui/form-dialog";
import { Notice } from "@/modules/people/components/panel-parts";
import { changePrinterStatusAction } from "../actions";
import { PRINTER_STATUS_LABEL, requiresStatusReason } from "../domain/rules";

type Props = { id: number; status: PrinterStatus; updatedAt: string; choices: PrinterStatus[] };

export function PrinterStatusControl({ id, status, updatedAt, choices }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <>
      <div hidden={choices.length === 0}>
        <FormDialog
          title="Alterar status"
          description={`Status atual: ${PRINTER_STATUS_LABEL[status]}`}
          trigger={{
            className: "inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright",
            content: (
              <>
                <ArrowLeftRight className="size-3.5" aria-hidden />
                Alterar status
              </>
            ),
          }}
          action={changePrinterStatusAction}
          submitLabel="Confirmar"
          onSuccess={setNotice}
        >
          {({ errorField, values }) => <Fields key={updatedAt} id={id} status={status} updatedAt={updatedAt} choices={choices} errorField={errorField} values={values} />}
        </FormDialog>
      </div>
      {notice && (
        <div className="w-full overflow-hidden rounded-lg border border-success/25">
          <Notice message={notice} onClose={() => setNotice(null)} />
        </div>
      )}
    </>
  );
}

function Fields({ id, status, updatedAt, choices, errorField, values }: Props & { errorField?: string; values?: Record<string, string> }) {
  const [to, setTo] = useState(values?.to ?? "");
  const required = to !== "" && requiresStatusReason(status, to as PrinterStatus);
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectedUpdatedAt" value={updatedAt} />
      <Field label="Novo status">
        <select name="to" required value={to} onChange={(e) => setTo(e.target.value)} className={inputClass}>
          <option value="">Escolha…</option>
          {choices.map((s) => (
            <option key={s} value={s}>
              {PRINTER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={required ? "Motivo" : "Motivo (opcional)"} invalid={errorField === "reason"}>
        <textarea name="reason" rows={3} required={required} maxLength={5000} defaultValue={values?.reason} className={`${inputClass} resize-y`} />
      </Field>
    </>
  );
}
