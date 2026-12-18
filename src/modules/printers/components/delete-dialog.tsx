"use client";

import { Trash2 } from "lucide-react";
import { FormDialog, type ActionResult } from "@/components/ui/form-dialog";

type Props = {
  id: number;
  name: string;
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  /** Com texto ao lado do ícone (cabeçalhos); sem ele, só o ícone (linhas de tabela). */
  labelled?: boolean;
  onSuccess?: (message: string) => void;
};

/** Botão de excluir com confirmação. */
export function DeleteDialog({ id, name, action, labelled = false, onSuccess }: Props) {
  return (
    <FormDialog
      title={`Excluir ${name}?`}
      trigger={{
        ariaLabel: `Excluir ${name}`,
        className: labelled
          ? "inline-flex items-center gap-2 rounded-lg border border-border-strong px-3.5 py-2 text-xs font-semibold text-muted hover:border-danger/60 hover:text-danger"
          : "rounded-md p-1.5 text-faint hover:bg-surface-3 hover:text-danger",
        content: (
          <>
            <Trash2 className="size-3.5" aria-hidden />
            {labelled && "Excluir"}
          </>
        ),
      }}
      action={action}
      submitLabel="Excluir"
      onSuccess={onSuccess}
    >
      {() => (
        <>
          <input type="hidden" name="id" value={id} />
          <p className="text-sm text-muted">Some das listas e dos formulários. Chamados, manutenções e movimentações antigas continuam registrados. Não dá para desfazer pela tela.</p>
        </>
      )}
    </FormDialog>
  );
}
