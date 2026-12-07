// Formulário para o técnico sugerir a atualização de um artigo publicado.
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canSuggestUpdate, canViewArticle } from "../domain/rules";
import { getArticleBySlug } from "../queries/detail";
import { getPendingSuggestionOf } from "../queries/review";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { SuggestionForm } from "./suggestion-form";

export async function SuggestView({ slug }: { slug: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer } = access;
  const article = await getArticleBySlug(db, slug);
  if (!article || !canViewArticle(viewer, article)) {
    return <PrintersNotice title="Artigo não encontrado" message="Confira o endereço ou volte à Base de Conhecimento." />;
  }
  if (!canSuggestUpdate(viewer, article)) {
    return (
      <PrintersNotice
        title="Sugestão não disponível"
        message="Só o técnico sugere atualização, e apenas em artigo publicado. O administrador edita o artigo diretamente."
      />
    );
  }
  const pending = await getPendingSuggestionOf(db, article.id, viewer.id);
  return (
    <div className="space-y-4">
      <Link href={`/base-conhecimento/artigos/${article.slug}`} className="text-xs text-muted hover:text-text">
        ← Voltar ao artigo
      </Link>
      <header>
        <h3 className="text-base font-semibold">Sugerir atualização</h3>
        <p className="mt-0.5 text-sm text-muted">
          {article.title} · versão {article.currentVersion}. O artigo não muda agora: o administrador compara o seu texto com o atual e decide.
        </p>
      </header>
      {pending ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
          Você já tem uma sugestão pendente para este artigo.{" "}
          <Link href="/base-conhecimento/revisao" className="text-gold hover:underline">
            Ver na fila de revisão
          </Link>
          .
        </p>
      ) : (
        <SuggestionForm articleId={article.id} slug={article.slug} initial={{ title: article.title, summary: article.summary, content: article.content }} />
      )}
    </div>
  );
}
