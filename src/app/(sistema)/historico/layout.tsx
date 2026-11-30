import type { Metadata } from "next";
import { Suspense } from "react";
import { HistoryTabs, HistoryTabsFallback } from "@/modules/history/components/history-tabs";

export const metadata: Metadata = { title: "Histórico" };

// Módulo Histórico: consulta, rastreabilidade e análise do passado dos PRs.
// Somente leitura: nada aqui altera PRs (alterações continuam pelo service de PRs).
export default function HistoricoLayout({ children }: LayoutProps<"/historico">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Histórico de PRs</h2>
        <p className="mt-0.5 text-sm text-muted">
          Consulte chamados anteriores, a trajetória de cada atendimento e as soluções aplicadas.
        </p>
      </div>
      {/* A aba ativa depende do endereço; em rotas com parâmetro ele só é conhecido na requisição. */}
      <Suspense fallback={<HistoryTabsFallback />}>
        <HistoryTabs />
      </Suspense>
      {children}
    </div>
  );
}
