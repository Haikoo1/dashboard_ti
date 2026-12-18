import type { Metadata } from "next";
import { Suspense } from "react";
import { HistoryDetailSkeleton, HistoryDetailView } from "@/modules/history/components/history-detail-view";
import { parseHistoryTab, parseOrigin } from "@/modules/history/domain/navigation";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";

export async function generateMetadata({ params }: PageProps<"/historico/[numero]">): Promise<Metadata> {
  const { numero } = await params;
  const number = parseTicketNumber(numero);
  return { title: number ? `Histórico ${number}` : "PR não encontrado" };
}

// Histórico completo de um PR: /historico/PR-2026-0001?aba=linha-do-tempo
// "origem" guarda os filtros da consulta, para o "Voltar" manter a pesquisa.
export default function HistoricoPrPage({ params, searchParams }: PageProps<"/historico/[numero]">) {
  return (
    <Suspense fallback={<HistoryDetailSkeleton />}>
      {Promise.all([params, searchParams]).then(([{ numero }, query]) => {
        const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
        return <HistoryDetailView number={numero} tab={parseHistoryTab(first(query.aba))} origin={parseOrigin(first(query.origem))} />;
      })}
    </Suspense>
  );
}
