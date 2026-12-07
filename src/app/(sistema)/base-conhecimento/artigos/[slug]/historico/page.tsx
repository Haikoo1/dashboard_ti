import { Suspense } from "react";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";
import { VersionHistoryView } from "@/modules/knowledge/components/version-history-view";

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default function HistoricoPage({ params, searchParams }: PageProps<"/base-conhecimento/artigos/[slug]/historico">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {Promise.all([params, searchParams]).then(([{ slug }, query]) => (
        <VersionHistoryView slug={slug} from={one(query.de)} to={one(query.para)} />
      ))}
    </Suspense>
  );
}
