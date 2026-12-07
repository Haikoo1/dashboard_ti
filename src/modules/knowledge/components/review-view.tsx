// Fila de revisão: artigos em revisão e sugestões de atualização.
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard } from "@/modules/dashboard/components/section-card";
import { formatDate } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canUseReviewQueue } from "../domain/rules";
import { getReviewQueue } from "../queries/review";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";

const SUGGESTION_STATUS = { PENDENTE: "Pendente", APLICADA: "Aplicada", RECUSADA: "Recusada" } as const;
const SUGGESTION_STYLE = {
  PENDENTE: "border-gold-line bg-gold-soft text-gold-bright",
  APLICADA: "border-success/35 bg-success/10 text-success",
  RECUSADA: "border-danger/35 bg-danger-soft text-danger",
} as const;

export async function ReviewView({ sent, decided }: { sent?: boolean; decided?: boolean }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer } = access;
  if (!canUseReviewQueue(viewer)) {
    return <PrintersNotice title="Revisão restrita à equipe de TI" message="A fila de revisão é de técnicos e administradores." />;
  }
  const admin = viewer.role === "ADMIN";
  const { inReview, suggestions } = await getReviewQueue(db, viewer);
  const flash = sent ? "Sugestão enviada. O administrador vai analisar." : decided ? "Decisão registrada." : null;

  return (
    <div className="space-y-4">
      <header>
        <h3 className="text-base font-semibold">Revisão</h3>
        <p className="mt-0.5 text-sm text-muted">
          {admin ? "Artigos esperando publicação e sugestões de atualização esperando decisão." : "Seus artigos em revisão e as suas sugestões de atualização, com a decisão do administrador."}
        </p>
      </header>
      {flash && (
        <p role="status" className="rounded-lg border border-success/35 bg-success/10 px-3 py-2 text-xs text-success">
          {flash}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard id="kb-em-revisao" title={`Artigos em revisão (${inReview.length})`}>
          {inReview.length === 0 ? (
            <p className="text-xs text-faint">Nenhum artigo esperando revisão.</p>
          ) : (
            <ul className="divide-y divide-border">
              {inReview.map((a) => (
                <li key={a.id} className="py-3 first:pt-0 last:pb-0">
                  <Link href={`/base-conhecimento/artigos/${a.slug}`} className="text-sm font-medium hover:text-gold">
                    {a.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {a.category.name} · {a.author.name} · enviado em {formatDate(a.updatedAt)}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">{a.summary}</p>
                  {admin && (
                    <p className="mt-1.5 text-[11px] text-faint">
                      Leia o artigo e use <em>Editar</em> para publicar ou devolver ao rascunho.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard id="kb-sugestoes" title={admin ? `Sugestões pendentes (${suggestions.length})` : `Minhas sugestões (${suggestions.length})`}>
          {suggestions.length === 0 ? (
            <p className="text-xs text-faint">{admin ? "Nenhuma sugestão esperando decisão." : "Você ainda não enviou sugestões."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {suggestions.map((s) => (
                <li key={s.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/base-conhecimento/revisao/sugestoes/${s.id}`} className="text-sm font-medium hover:text-gold">
                      {s.article.title}
                    </Link>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${SUGGESTION_STYLE[s.status]}`}>{SUGGESTION_STATUS[s.status]}</span>
                  </div>
                  <p className="text-xs text-muted">{s.reason}</p>
                  <p className="text-[11px] text-faint">
                    {s.author.name} · {formatDate(s.createdAt)}
                    {s.status === "PENDENTE" && s.baseVersion !== s.article.currentVersion ? " · o artigo mudou desde então" : ""}
                    {s.decidedBy && s.decidedAt ? ` · ${SUGGESTION_STATUS[s.status].toLowerCase()} por ${s.decidedBy.name} em ${formatDate(s.decidedAt)}` : ""}
                  </p>
                  {s.decisionNote && <p className="text-[11px] text-muted">Observação: {s.decisionNote}</p>}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
