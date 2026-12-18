// Histórico de versões do artigo e comparação entre duas versões.
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { DatabaseOffline } from "@/modules/dashboard/components/database-offline";
import { SectionCard } from "@/modules/dashboard/components/section-card";
import { formatDateTime } from "@/modules/dashboard/domain/format";
import { isDatabaseReachable } from "@/modules/dashboard/queries/shared";
import { PrintersNotice } from "@/modules/printers/components/printers-access";
import { canRestoreVersion, canViewHistory } from "../domain/rules";
import { getArticleBySlug } from "../queries/detail";
import { getVersion, listVersions } from "../queries/versions";
import { DiffView } from "./diff-view";
import { KnowledgeAccessDenied, getKnowledgeAccess } from "./knowledge-access";
import { RestoreButton } from "./restore-button";

const toNumber = (value: string | undefined) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : null;
};

export async function VersionHistoryView({ slug, from, to }: { slug: string; from?: string; to?: string }) {
  await connection();
  if (!(await isDatabaseReachable(db))) return <DatabaseOffline />;
  const access = await getKnowledgeAccess();
  if (!access.allowed) return <KnowledgeAccessDenied viewer={access.viewer} />;
  const { viewer } = access;
  const article = await getArticleBySlug(db, slug);
  if (!article || !canViewHistory(viewer, article)) {
    return <PrintersNotice title="Histórico indisponível" message="O artigo não existe ou o histórico de versões não está disponível para o seu perfil." />;
  }
  const versions = await listVersions(db, article.id);
  const latest = versions[0]?.number;
  // Padrão: a versão mais recente contra a anterior.
  const afterNumber = toNumber(to) ?? latest;
  const beforeNumber = toNumber(from) ?? (afterNumber ? afterNumber - 1 : null);
  const [before, after] =
    beforeNumber && afterNumber && beforeNumber !== afterNumber
      ? await Promise.all([getVersion(db, article.id, beforeNumber), getVersion(db, article.id, afterNumber)])
      : [null, null];
  const canRestore = canRestoreVersion(viewer) && article.status !== "ARQUIVADO";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/base-conhecimento/artigos/${article.slug}`} className="text-xs text-muted hover:text-text">
          ← Voltar ao artigo
        </Link>
      </div>
      <header>
        <h3 className="text-base font-semibold">Histórico de versões</h3>
        <p className="mt-0.5 text-sm text-muted">{article.title}</p>
      </header>

      {versions.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
          Este artigo ainda não foi publicado: as versões começam na primeira publicação.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <SectionCard id="kb-versoes" title={`${versions.length} ${versions.length === 1 ? "versão" : "versões"}`}>
            <ol className="divide-y divide-border">
              {versions.map((v) => {
                const previous = versions.find((o) => o.number === v.number - 1);
                const isCurrent = v.number === article.currentVersion;
                return (
                  <li key={v.number} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold">Versão {v.number}</span>
                      {isCurrent && <span className="rounded-full border border-gold-line bg-gold-soft px-2 py-0.5 text-[10px] font-medium text-gold-bright">Atual</span>}
                      {v.restoredFromNumber && <span className="rounded-full border border-border-strong px-2 py-0.5 text-[10px] text-muted">Restaurada da v{v.restoredFromNumber}</span>}
                    </div>
                    <p className="text-[11px] text-faint">
                      {v.author.name} · {formatDateTime(v.createdAt)}
                    </p>
                    {v.changeNote && <p className="text-xs text-muted">{v.changeNote}</p>}
                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      {previous && (
                        <Link href={`?de=${previous.number}&para=${v.number}`} className="text-gold hover:underline">
                          Comparar com v{previous.number}
                        </Link>
                      )}
                      {!isCurrent && (
                        <Link href={`?de=${v.number}&para=${article.currentVersion}`} className="text-gold hover:underline">
                          Comparar com a atual
                        </Link>
                      )}
                    </div>
                    {canRestore && !isCurrent && <RestoreButton articleId={article.id} number={v.number} expectedUpdatedAt={article.updatedAt.toISOString()} />}
                  </li>
                );
              })}
            </ol>
          </SectionCard>

          <div className="min-w-0">
            {before && after ? (
              <>
                <h4 className="mb-3 text-sm font-semibold">
                  Versão {before.number} → versão {after.number}
                </h4>
                <DiffView before={before} after={after} beforeLabel={`v${before.number}`} afterLabel={`v${after.number}`} />
              </>
            ) : (
              <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">
                {versions.length < 2 ? "Só existe uma versão: não há o que comparar ainda." : "Escolha duas versões diferentes para comparar."}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
