import type { Metadata } from "next";
import { Suspense } from "react";
import { HistoryView, HistoryViewSkeleton } from "@/modules/history/components/history-view";

export const metadata: Metadata = { title: "Histórico" };

// Consulta histórica. Pesquisa, filtros, ordenação e página ficam no endereço.
export default function HistoricoPage({ searchParams }: PageProps<"/historico">) {
  return (
    <div className="space-y-5">
      <Suspense fallback={<HistoryViewSkeleton />}>
        {searchParams.then((params) => (
          <HistoryView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
