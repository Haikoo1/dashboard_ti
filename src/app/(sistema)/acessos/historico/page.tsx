import { Suspense } from "react";
import { AccessHistoryView } from "@/modules/access/components/access-history-view";
import { SectionSkeleton } from "@/modules/dashboard/components/section-card";

export default function HistoricoAcessosPage({ searchParams }: PageProps<"/acessos/historico">) {
  return (
    <Suspense fallback={<SectionSkeleton rows={8} />}>
      {searchParams.then((params) => (
        <AccessHistoryView searchParams={params} />
      ))}
    </Suspense>
  );
}
