"use client";

// Botões de administrador da senha: guardar/trocar e apagar. A senha digitada sai do navegador só
// no envio do formulário e nunca volta na resposta.
import { Trash2 } from "lucide-react";
import { Field, FormDialog } from "@/components/ui/form-dialog";
import { clearSecretAction, setSecretAction } from "../actions";
import { SecretInput } from "./secret-input";

const trigger = (label: string) => ({
  className: "inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-2 text-xs font-medium text-muted transition-colors hover:text-text",
  content: <>{label}</>,
});

export function SetSecretDialog({ accessId, replacing }: { accessId: number; replacing: boolean }) {
  return (
    <FormDialog
      title={replacing ? "Trocar senha" : "Guardar senha"}
      description="A senha é cifrada antes de ir para o banco e não pode ser lida de volta por listas ou relatórios."
      trigger={trigger(replacing ? "Trocar senha" : "Guardar senha")}
      action={setSecretAction}
      submitLabel={replacing ? "Trocar" : "Guardar"}
    >
      {({ errorField }) => (
        <>
          <input type="hidden" name="id" value={accessId} />
          <Field label="Senha *" invalid={errorField === "secret"} hint="Até 4096 bytes. Espaços no começo e no fim são mantidos.">
            <SecretInput required />
          </Field>
        </>
      )}
    </FormDialog>
  );
}

export function ClearSecretDialog({ accessId }: { accessId: number }) {
  return (
    <FormDialog
      title="Apagar senha"
      description="O acesso continua cadastrado; só a senha guardada é removida. Não dá para desfazer."
      trigger={{
        className: "inline-flex items-center gap-1.5 rounded-lg border border-danger/35 px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft",
        content: (
          <>
            <Trash2 className="size-3.5" aria-hidden />
            Apagar
          </>
        ),
      }}
      action={clearSecretAction}
      submitLabel="Apagar senha"
    >
      {() => <input type="hidden" name="id" value={accessId} />}
    </FormDialog>
  );
}
