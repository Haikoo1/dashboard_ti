"use server";

// Server Actions do cofre de acessos. O service confere permissão, trava de identidade e dados;
// aqui só se lê o formulário e se converte o erro em mensagem.
//
// REGRAS QUE ESTE ARQUIVO PRECISA MANTER:
// - A senha digitada NUNCA volta no resultado da ação (nem como "valores para reabrir o formulário")
//   e NUNCA vai para o log: só o nome e o código do erro.
// - revealSecretAction devolve a senha uma única vez, só a quem pediu, e não chama refresh() nem
//   revalidate: a resposta não pode carregar uma página renderizada nem ser reaproveitada.
// - Nada aqui usa `use cache`.
import { NO_OWNER_MESSAGE } from "@/modules/people/owner";
import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import type { ActionResult } from "@/components/ui/form-dialog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { AccessError } from "./domain/rules";
import { archiveAccess, createAccess, reactivateAccess, updateAccess } from "./service/access-service";
import { createAccessCategory, updateAccessCategory } from "./service/category-service";
import { confirmLoginPassword } from "@/modules/auth/reauth";
import { recordSecretCopy, revealSecret } from "./service/reveal-service";
import { clearAccessSecret, setAccessSecret } from "./service/secret-service";

type Values = Record<string, string>;

/** Campos de formulário que carregam senha: nunca são devolvidos ao navegador (vale também para campos futuros com estes nomes). */
const SECRET_FIELD_NAME = /secret|senha|passw/i;

export async function saveAccessAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let id = 0;
  const result = await run(form, async (actorId, v) => {
    const input = {
      name: v.name ?? "",
      url: v.url,
      username: v.username,
      description: v.description,
      notes: v.notes,
      categoryId: v.categoryId,
    };
    if (v.id) {
      const saved = await updateAccess(db, actorId, { ...input, id: Number(v.id), expectedUpdatedAt: new Date(v.expectedUpdatedAt) });
      id = saved.id;
      return "Acesso salvo.";
    }
    const saved = await createAccess(db, actorId, input, { secret: v.secret ? v.secret : undefined });
    id = saved.id;
    return "Acesso cadastrado.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect(`/acessos/${id}?salvo=1`);
  return result;
}

export async function changeAccessStatusAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const input = { id: Number(v.id), expectedUpdatedAt: new Date(v.expectedUpdatedAt) };
    if (v.to === "ARQUIVADO") {
      await archiveAccess(db, actorId, input);
      return "Acesso arquivado.";
    }
    if (v.to === "ATIVO") {
      await reactivateAccess(db, actorId, input);
      return "Acesso reativado.";
    }
    throw new AccessError("DADOS_INVALIDOS", "Situação inválida.");
  });
}

export async function setSecretAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const { replaced } = await setAccessSecret(db, actorId, { id: Number(v.id), secret: v.secret ?? "" });
    return replaced ? "Senha trocada." : "Senha guardada.";
  });
}

export async function clearSecretAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await clearAccessSecret(db, actorId, { id: Number(v.id) });
    return "Senha apagada.";
  });
}

export async function saveAccessCategoryAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const input = { name: v.name ?? "", description: v.description, sortOrder: v.sortOrder, active: v.active };
    if (v.id) {
      await updateAccessCategory(db, actorId, { ...input, id: Number(v.id) });
      return "Categoria atualizada.";
    }
    await createAccessCategory(db, actorId, { ...input, active: "on" });
    return "Categoria cadastrada.";
  });
}

async function run(form: FormData, operation: (actorId: number, values: Values) => Promise<string>): Promise<ActionResult> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Values;
  // Cópia que pode voltar ao navegador: sem os campos de senha.
  const echo: Values = Object.fromEntries(Object.entries(values).filter(([key]) => !SECRET_FIELD_NAME.test(key)));
  try {
    const actor = await getCurrentUser();
    if (!actor) return { ok: false, message: NO_OWNER_MESSAGE, values: echo };
    const message = await operation(actor.id, values);
    refresh();
    return { ok: true, message };
  } catch (e) {
    unstable_rethrow(e); // o redirecionamento para o login precisa passar
    if (e instanceof AccessError) {
      if (e.code === "CONFLITO") refresh();
      return { ok: false, message: e.message, field: e.field, values: echo };
    }
    logFailure(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values: echo };
  }
}

/** Log sem conteúdo: só o tipo do erro. A mensagem original pode conter dados do formulário. */
function logFailure(e: unknown): void {
  console.error("Falha inesperada no cofre de acessos:", { name: e instanceof Error ? e.name : typeof e });
}

export type RevealResult = { ok: true; secret: string } | { ok: false; message: string };
export type CopyResult = { ok: boolean; message: string };

const CONFIRMATION_MESSAGE = {
  wrong: "Senha do login incorreta.",
  blocked: "Muitas tentativas. Aguarde 15 minutos e tente de novo.",
  off: "O login não está configurado neste ambiente.",
} as const;
/**
 * Chamada só quando a pessoa pede para ver ou copiar. Nada é renderizado nem guardado em cache.
 * Exige a senha do login digitada de novo, a cada revelação: um cookie de sessão roubado não basta.
 * A senha digitada só é comparada com o resumo do ambiente; nunca é registrada nem devolvida.
 */
export async function revealSecretAction(accessId: number, loginPassword: string): Promise<RevealResult> {
  try {
    const actor = await getCurrentUser();
    if (!actor) return { ok: false, message: NO_OWNER_MESSAGE };
    const confirmation = await confirmLoginPassword(typeof loginPassword === "string" ? loginPassword : "");
    if (confirmation !== "ok") return { ok: false, message: CONFIRMATION_MESSAGE[confirmation] };
    const { secret } = await revealSecret(db, actor.id, { id: accessId });
    return { ok: true, secret };
  } catch (e) {
    unstable_rethrow(e); // o redirecionamento para o login precisa passar
    if (e instanceof AccessError) return { ok: false, message: e.message };
    logFailure(e);
    return { ok: false, message: "Não foi possível abrir a senha. Tente novamente." };
  }
}

/** O navegador avisa que copiou. É só um aviso (o registro confiável é o de revelação). */
export async function copySecretAction(accessId: number): Promise<CopyResult> {
  try {
    const actor = await getCurrentUser();
    if (!actor) return { ok: false, message: NO_OWNER_MESSAGE };
    await recordSecretCopy(db, actor.id, { id: accessId });
    return { ok: true, message: "Cópia registrada." };
  } catch (e) {
    unstable_rethrow(e); // o redirecionamento para o login precisa passar
    if (e instanceof AccessError) return { ok: false, message: e.message };
    logFailure(e);
    return { ok: false, message: "Não foi possível registrar a cópia." };
  }
}
