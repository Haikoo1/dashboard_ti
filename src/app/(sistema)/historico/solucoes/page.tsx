import type { Metadata } from "next";
import { Suspense } from "react";
import { SolutionsView } from "@/modules/history/components/solutions-view";

export const metadata: Metadata = { title: "Soluções anteriores" };

// Pesquisa de soluções aplicadas em PRs anteriores (/historico/solucoes?busca=...).
export default function SolucoesPage({ searchParams }: PageProps<"/historico/solucoes">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" aria-hidden />}>
      {searchParams.then((params) => (
        <SolutionsView searchParams={params} />
      ))}
    </Suspense>
  );
}
