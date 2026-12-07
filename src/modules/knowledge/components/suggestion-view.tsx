// Uma sugestão: comparação com o texto atual e, para o administrador, a decisão.
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canDecideSuggestion, canViewSuggestion } from "../domain/rules";
import { getSuggestion } from "../queries/review";
import { DiffView } from "./diff-view";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { SuggestionDecision } from "./suggestion-decision";

export async function SuggestionView({ id }: { id: number }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer } = access;
  const suggestion = Number.isInteger(id) ? await getSuggestion(db, id) : null;
  if (!suggestion || !canViewSuggestion(viewer, suggestion)) {
    return <PrintersNotice title="Sugestão não encontrada" message="A sugestão não existe ou não é sua. Volte à fila de revisão." />;
  }
  const { article } = suggestion;
  const pending = suggestion.status === "PENDENTE";
  const stale = suggestion.baseVersion !== article.currentVersion;
  const notPublished = article.status !== "PUBLICADO";
  const blockedReason = stale
    ? `O artigo mudou depois da sugestão (versão ${suggestion.baseVersion} → ${article.currentVersion}). Não dá para aplicar: recuse e peça uma nova sugestão.`
    : notPublished
      ? "O artigo não está mais publicado. Recuse a sugestão ou publique o artigo de novo."
      : undefined;

  return (
    <div className="space-y-4">
      <Link href="/base-conhecimento/revisao" className="text-xs text-muted hover:text-text">
        ← Voltar à revisão
      </Link>
      <header className="space-y-1">
        <h3 className="text-base font-semibold">Sugestão para “{article.title}”</h3>
        <p className="text-xs text-faint">
          {suggestion.author.name} · {formatDateTime(suggestion.createdAt)} · sobre a versão {suggestion.baseVersion}
          {" · "}
          <Link href={`/base-conhecimento/artigos/${article.slug}`} className="text-gold hover:underline">
            abrir artigo
          </Link>
        </p>
        <p className="text-sm text-muted">Motivo: {suggestion.reason}</p>
        {!pending && (
          <p className="text-xs text-muted">
            {suggestion.status === "APLICADA" ? "Aplicada" : "Recusada"} por {suggestion.decidedBy?.name} em {suggestion.decidedAt ? formatDateTime(suggestion.decidedAt) : ""}
            {suggestion.decisionNote ? ` · ${suggestion.decisionNote}` : ""}
          </p>
        )}
      </header>
      {pending && stale && <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">{blockedReason}</p>}
      <DiffView before={article} after={suggestion} beforeLabel="artigo atual" afterLabel="sugestão" />
      {pending && canDecideSuggestion(viewer) && <SuggestionDecision id={suggestion.id} canApply={!blockedReason} blockedReason={stale ? undefined : blockedReason} />}
    </div>
  );
}
