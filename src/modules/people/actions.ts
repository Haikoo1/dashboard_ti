"use server";

// Server Actions dos setores.
// Cada ação valida tudo no servidor (o service confere permissão e dados) e
// devolve um resultado simples para o formulário exibir.
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "./current-user";
import { PeopleError } from "./domain";
import { createSector, updateSector } from "./service";

export type FormResult = {
  ok: boolean;
  message: string;
  /** Erro ligado a um campo específico do formulário. */
  field?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado após um erro. */
  values?: Record<string, string>;
};

export async function saveSectorAction(_prev: FormResult | null, form: FormData): Promise<FormResult> {
  return run(form, async (actorId) => {
    const id = optionalNumber(form.get("id"));
    const input = { name: String(form.get("name") ?? "") };
    if (id === null) {
      const sector = await createSector(db, actorId, input);
      return `Setor "${sector.name}" cadastrado.`;
    }
    const sector = await updateSector(db, actorId, { ...input, id, active: form.get("active") === "on" });
    return `Setor "${sector.name}" atualizado.`;
  });
}

/** Executa a operação em nome do dono e converte erros de regra em mensagens. */
async function run(form: FormData, operation: (actorId: number | null) => Promise<string>): Promise<FormResult> {
  const actor = await getCurrentUser();
  try {
    const message = await operation(actor?.id ?? null);
    refresh();
    return { ok: true, message };
  } catch (e) {
    const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;
    if (e instanceof PeopleError) return { ok: false, message: e.message, field: e.field, values };
    console.error(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values };
  }
}

function optionalNumber(value: FormDataEntryValue | null): number | null {
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : null;
}
