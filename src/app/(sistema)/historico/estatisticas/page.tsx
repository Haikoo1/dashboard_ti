import type { Metadata } from "next";
import { Suspense } from "react";
import { StatsView } from "@/modules/history/components/stats-view";

export const metadata: Metadata = { title: "Estatísticas históricas" };

// Indicadores, gráficos e comparação de períodos (/historico/estatisticas?periodo=6m&comparar=ano).
export default function EstatisticasPage({ searchParams }: PageProps<"/historico/estatisticas">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" aria-hidden />}>
      {searchParams.then((params) => (
        <StatsView searchParams={params} />
      ))}
    </Suspense>
  );
}
