"use server";

// Server Actions da Base de Conhecimento. O service confere permissão e dados;
// aqui só se lê o formulário e se converte o erro em mensagem.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/ui/form-dialog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/people/current-user";
import { STATUSES, KnowledgeError } from "./domain/rules";
import { changeArticleStatus, createArticle, updateArticle } from "./service/article-service";
import { createSuggestion, decideSuggestion, restoreVersion } from "./service/review-service";
import { rateArticle, removeRating } from "./service/rating-service";
import { registerArticleView } from "./service/view-service";
import { createCategory, createType, updateCategory, updateTag, updateType } from "./service/taxonomy-service";

type Values = Record<string, string>;

export async function saveArticleAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let slug = "";
  const result = await run(form, async (actorId, v) => {
    const input = {
      title: v.title ?? "",
      summary: v.summary ?? "",
      content: v.content ?? "",
      typeId: v.typeId,
      categoryId: v.categoryId,
      visibility: v.visibility as never,
      keywords: v.keywords,
      tags: v.tags,
      tickets: v.tickets,
      printers: v.printers,
      printerModels: v.printerModels,
      tonerModels: v.tonerModels,
      manufacturers: v.manufacturers,
      fromSolution: v.fromSolution,
      featured: v.featured,
      changeNote: v.changeNote,
    };
    const article = v.id
      ? await updateArticle(db, actorId, { ...input, id: Number(v.id), expectedUpdatedAt: new Date(v.expectedUpdatedAt) })
      : await createArticle(db, actorId, input);
    slug = article.slug;
    return "Artigo salvo.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect(`/base-conhecimento/artigos/${slug}/editar?salvo=1`);
  return result;
}

export async function changeArticleStatusAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const to = STATUSES.find((s) => s === v.to);
    if (!to) throw new KnowledgeError("DADOS_INVALIDOS", "Status inválido.");
    await changeArticleStatus(db, actorId, { id: Number(v.id), to, expectedUpdatedAt: new Date(v.expectedUpdatedAt) });
    return "Status atualizado.";
  });
}

export async function saveCategoryAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const input = { name: v.name ?? "", description: v.description, sortOrder: v.sortOrder, active: v.active };
    if (v.id) {
      await updateCategory(db, actorId, { ...input, id: Number(v.id) });
      return "Categoria atualizada.";
    }
    await createCategory(db, actorId, { ...input, active: "on" });
    return "Categoria cadastrada.";
  });
}

export async function saveTypeAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    const input = { name: v.name ?? "", sortOrder: v.sortOrder, active: v.active };
    if (v.id) {
      await updateType(db, actorId, { ...input, id: Number(v.id) });
      return "Tipo atualizado.";
    }
    await createType(db, actorId, { ...input, active: "on" });
    return "Tipo cadastrado.";
  });
}

export async function saveTagAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await updateTag(db, actorId, { id: Number(v.id), displayName: v.displayName ?? "", active: v.active });
    return "Tag atualizada.";
  });
}

export async function restoreVersionAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await restoreVersion(db, actorId, { articleId: Number(v.articleId), number: Number(v.number), expectedUpdatedAt: new Date(v.expectedUpdatedAt) });
    return "Versão restaurada. Uma nova versão foi criada com o texto antigo.";
  });
}

export async function saveSuggestionAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await run(form, async (actorId, v) => {
    await createSuggestion(db, actorId, { articleId: Number(v.articleId), title: v.title ?? "", summary: v.summary ?? "", content: v.content ?? "", reason: v.reason ?? "" });
    return "Sugestão enviada.";
  });
  // redirect() funciona lançando uma exceção: precisa ficar fora do try.
  if (result.ok) redirect("/base-conhecimento/revisao?enviada=1");
  return result;
}

export async function decideSuggestionAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await run(form, async (actorId, v) => {
    const decision = v.decision === "APLICAR" || v.decision === "RECUSAR" ? v.decision : null;
    if (!decision) throw new KnowledgeError("DADOS_INVALIDOS", "Decisão inválida.");
    await decideSuggestion(db, actorId, { id: Number(v.id), decision, note: v.note });
    return decision === "APLICAR" ? "Sugestão aplicada." : "Sugestão recusada.";
  });
  if (result.ok) redirect("/base-conhecimento/revisao?decidida=1");
  return result;
}

async function run(form: FormData, operation: (actorId: number, values: Values) => Promise<string>): Promise<ActionResult> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Values;
  const actor = await getCurrentUser();
  if (!actor) return { ok: false, message: "Escolha quem está usando o sistema no canto superior direito.", values };
  try {
    const message = await operation(actor.id, values);
    refresh();
    return { ok: true, message };
  } catch (e) {
    if (e instanceof KnowledgeError) {
      if (e.code === "CONFLITO") refresh();
      return { ok: false, message: e.message, field: e.field, values };
    }
    console.error(e);
    return { ok: false, message: "Não foi possível salvar. Tente novamente.", values };
  }
}

/** Chamada pela página do artigo. Não atualiza a tela: a contagem aparece na próxima visita. */
export async function registerViewAction(articleId: number): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor || !Number.isInteger(articleId)) return;
  try {
    await registerArticleView(db, actor.id, articleId);
  } catch (e) {
    console.error(e);
  }
}

export async function rateArticleAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    if (v.helpful !== "sim" && v.helpful !== "nao") throw new KnowledgeError("DADOS_INVALIDOS", "Escolha Sim ou Não.");
    await rateArticle(db, actorId, { articleId: Number(v.articleId), helpful: v.helpful === "sim", reason: v.reason });
    return "Obrigado pela avaliação.";
  });
}

export async function removeRatingAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(form, async (actorId, v) => {
    await removeRating(db, actorId, Number(v.articleId));
    return "Avaliação removida.";
  });
}
