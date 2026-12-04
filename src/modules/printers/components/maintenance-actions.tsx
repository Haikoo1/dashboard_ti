"use client";

// Diálogos de manutenção. Ficam montados mesmo depois que a manutenção encerra,
// para o aviso de sucesso não se perder. O service confere tudo de novo.
import { Ban, Check, Pencil, Wrench } from "lucide-react";
import { useState } from "react";
import type { MaintenanceStatus, MaintenanceType } from "@/generated/prisma/enums";
import { Field, FormDialog, inputClass, type FormState } from "@/components/ui/form-dialog";
import { Notice } from "@/modules/people/components/panel-parts";
import { cancelMaintenanceAction, concludeMaintenanceAction, openMaintenanceAction, updateMaintenanceAction } from "../actions";
import { MAINTENANCE_STATUS_LABEL, MAINTENANCE_TYPE_LABEL } from "../domain/maintenance";
import { MAINTENANCE_TYPES } from "../domain/schemas";

type Technician = { id: number; name: string };

export type EditableMaintenance = {
  id: number;
  type: MaintenanceType;
  status: MaintenanceStatus;
  problem: string;
  diagnosis: string | null;
  solution: string | null;
  notes: string | null;
  technician: Technician;
  updatedAt: string;
};

const primary = "inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright";
const secondary = "inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-1.5 text-xs font-medium text-muted hover:border-gold-line hover:text-text";

function useNotice() {
  const [notice, setNotice] = useState<string | null>(null);
  const element = notice && (
    <div className="w-full overflow-hidden rounded-lg border border-success/25">
      <Notice message={notice} onClose={() => setNotice(null)} />
    </div>
  );
  return [element, setNotice] as const;
}

export function OpenMaintenance({
  printerId,
  technicians,
  viewerId,
  suggestStatus,
}: {
  printerId: number;
  technicians: Technician[];
  viewerId: number;
  suggestStatus: boolean;
}) {
  const [notice, setNotice] = useNotice();
  return (
    <div className="flex flex-col items-end gap-2">
      <FormDialog
        title="Abrir manutenção"
        description="A data de abertura é registrada automaticamente."
        trigger={{ className: primary, content: <><Wrench className="size-3.5" aria-hidden />Abrir manutenção</> }}
        action={openMaintenanceAction}
        submitLabel="Abrir"
        onSuccess={setNotice}
      >
        {({ errorField, values }) => (
          <>
            <input type="hidden" name="printerId" value={printerId} />
            <TypeAndTechnician type={values?.type ?? ""} technicianId={values?.technicianId ?? String(viewerId)} technicians={technicians} errorField={errorField} />
            <Text name="problem" label="Descrição do problema" required value={values?.problem} errorField={errorField} />
            <Text name="diagnosis" label="Diagnóstico (opcional)" value={values?.diagnosis} errorField={errorField} />
            <Text name="notes" label="Observações (opcional)" value={values?.notes} errorField={errorField} />
            {suggestStatus && <StatusCheck label="Mudar o status da impressora para Em manutenção" values={values} />}
          </>
        )}
      </FormDialog>
      {notice}
    </div>
  );
}

export function MaintenanceActions({
  maintenance: m,
  open,
  technicians,
  suggestReactivate,
}: {
  maintenance: EditableMaintenance;
  open: boolean;
  technicians: Technician[];
  suggestReactivate: boolean;
}) {
  const [notice, setNotice] = useNotice();
  // O técnico registrado continua na lista mesmo que tenha sido desativado.
  const options = technicians.some((t) => t.id === m.technician.id) ? technicians : [...technicians, { id: m.technician.id, name: `${m.technician.name} (inativo)` }];
  const hidden = (
    <>
      <input type="hidden" name="id" value={m.id} />
      <input type="hidden" name="expectedUpdatedAt" value={m.updatedAt} />
    </>
  );
  const check = (values: FormState["values"]) => suggestReactivate && <StatusCheck label="Voltar a impressora para Ativa" values={values} />;
  return (
    <>
      <div hidden={!open} className="flex flex-wrap justify-end gap-2">
        <FormDialog
          title="Atualizar manutenção"
          trigger={{ className: secondary, content: <><Pencil className="size-3.5" aria-hidden />Atualizar</>, ariaLabel: `Atualizar manutenção ${m.id}` }}
          action={updateMaintenanceAction}
          submitLabel="Salvar"
          onSuccess={setNotice}
        >
          {({ errorField, values }) => (
            <div key={m.updatedAt} className="space-y-4">
              {hidden}
              <Field label="Situação" invalid={errorField === "status"}>
                <select name="status" defaultValue={values?.status ?? m.status} className={inputClass}>
                  {(m.status === "ABERTA" ? (["ABERTA", "EM_ANDAMENTO"] as const) : (["EM_ANDAMENTO"] as const)).map((s) => (
                    <option key={s} value={s}>
                      {MAINTENANCE_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </Field>
              <TypeAndTechnician type={values?.type ?? m.type} technicianId={values?.technicianId ?? String(m.technician.id)} technicians={options} errorField={errorField} />
              <Text name="problem" label="Descrição do problema" required value={values?.problem ?? m.problem} errorField={errorField} />
              <Text name="diagnosis" label="Diagnóstico" value={values?.diagnosis ?? m.diagnosis} errorField={errorField} />
              <Text name="solution" label="Solução" value={values?.solution ?? m.solution} errorField={errorField} />
              <Text name="notes" label="Observações" value={values?.notes ?? m.notes} errorField={errorField} />
            </div>
          )}
        </FormDialog>
        <FormDialog
          title="Concluir manutenção"
          description="Depois de concluída, não pode mais ser alterada."
          trigger={{ className: secondary, content: <><Check className="size-3.5" aria-hidden />Concluir</>, ariaLabel: `Concluir manutenção ${m.id}` }}
          action={concludeMaintenanceAction}
          submitLabel="Concluir"
          onSuccess={setNotice}
        >
          {({ errorField, values }) => (
            <div key={m.updatedAt} className="space-y-4">
              {hidden}
              <Text name="solution" label="Solução aplicada" required value={values?.solution ?? m.solution} errorField={errorField} />
              <Text name="diagnosis" label="Diagnóstico" value={values?.diagnosis ?? m.diagnosis} errorField={errorField} />
              <Text name="notes" label="Observações" value={values?.notes ?? m.notes} errorField={errorField} />
              {check(values)}
            </div>
          )}
        </FormDialog>
        <FormDialog
          title="Cancelar manutenção"
          description="O registro permanece no histórico."
          trigger={{ className: secondary, content: <><Ban className="size-3.5" aria-hidden />Cancelar</>, ariaLabel: `Cancelar manutenção ${m.id}` }}
          action={cancelMaintenanceAction}
          submitLabel="Cancelar manutenção"
          onSuccess={setNotice}
        >
          {({ errorField, values }) => (
            <div key={m.updatedAt} className="space-y-4">
              {hidden}
              <Text name="reason" label="Motivo do cancelamento" required value={values?.reason} errorField={errorField} />
              {check(values)}
            </div>
          )}
        </FormDialog>
      </div>
      {notice}
    </>
  );
}

function TypeAndTechnician({ type, technicianId, technicians, errorField }: { type: string; technicianId: string; technicians: Technician[]; errorField?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Tipo" invalid={errorField === "type"}>
        <select name="type" required defaultValue={type} className={inputClass}>
          <option value="">Escolha…</option>
          {MAINTENANCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {MAINTENANCE_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Técnico" invalid={errorField === "technicianId"}>
        <select name="technicianId" required defaultValue={technicianId} className={inputClass}>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function Text({ name, label, value, required, errorField }: { name: string; label: string; value?: string | null; required?: boolean; errorField?: string }) {
  return (
    <Field label={label} invalid={errorField === name}>
      <textarea name={name} rows={2} required={required} maxLength={5000} defaultValue={value ?? ""} className={`${inputClass} resize-y`} />
    </Field>
  );
}

/** Sugestão marcada; quem registra pode desmarcar. */
function StatusCheck({ label, values }: { label: string; values?: Record<string, string> }) {
  return (
    <label className="flex items-center gap-2 text-xs text-text">
      <input type="checkbox" name="changeStatus" defaultChecked={values ? values.changeStatus === "on" : true} className="accent-[var(--gold)]" />
      {label}
    </label>
  );
}
