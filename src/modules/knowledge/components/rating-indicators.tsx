// Indicadores de "Foi útil?" na página inicial da Base (equipe de TI).
import { ThumbsUp } from "lucide-react";
import Link from "next/link";
import { SectionCard, SectionEmpty } from "@/modules/dashboard/components/section-card";
import { formatDate, formatNumber } from "@/modules/dashboard/domain/format";
import { MIN_VOTES_FOR_RANKING } from "../domain/ratings";
import type { RatedArticle, RatingIndicators } from "../queries/ratings";

export function RatingIndicatorsPanel({ data }: { data: RatingIndicators }) {
  return (
    <SectionCard id="kb-avaliacoes" title="Avaliações" subtitle="“Foi útil?” nos artigos publicados">
      {data.votes === 0 ? (
        <SectionEmpty icon={<ThumbsUp className="size-7" strokeWidth={1.6} />} title="Nenhuma avaliação ainda" hint="Os votos aparecem conforme os artigos forem avaliados." />
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label="Votos" value={formatNumber(data.votes)} />
            <Stat label="Acharam útil" value={data.percent === null ? "-" : `${data.percent}%`} />
            <Stat label="Artigos avaliados" value={formatNumber(data.rated)} />
            <Stat label="Sem avaliação" value={formatNumber(data.unrated)} />
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <RatedList title="Mais úteis" items={data.best} />
            <RatedList title="Precisam de revisão" items={data.attention} />
          </div>
          {data.recentReasons.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-faint">O que faltou, segundo os votos “Não”</p>
              <ul className="divide-y divide-border">
                {data.recentReasons.map((r, i) => (
                  <li key={i} className="py-2 text-xs first:pt-0 last:pb-0">
                    <Link href={`/base-conhecimento/artigos/${r.articleSlug}`} className="font-medium hover:text-gold">
                      {r.articleTitle}
                    </Link>
                    <p className="mt-0.5 text-muted">{r.reason}</p>
                    <p className="text-[11px] text-faint">{formatDate(r.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2.5">
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function RatedList({ title, items }: { title: string; items: RatedArticle[] }) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium text-faint">{title}</p>
      {items.length === 0 ? (
        <p className="text-xs text-faint">Nenhum artigo com {MIN_VOTES_FOR_RANKING} votos ou mais nesta faixa.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0">
              <Link href={`/base-conhecimento/artigos/${a.slug}`} className="min-w-0 truncate font-medium hover:text-gold">
                {a.title}
              </Link>
              <span className="shrink-0 tabular-nums text-muted">
                {a.percent}% · {a.helpful + a.notHelpful} votos
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
