import type { Metadata } from "next";
import { Suspense } from "react";
import { RecurrenceView } from "@/modules/history/components/recurrence-view";

export const metadata: Metadata = { title: "Problemas recorrentes" };

// Problemas recorrentes: PRs com títulos semelhantes (/historico/recorrentes?periodo=6m).
export default function RecorrentesPage({ searchParams }: PageProps<"/historico/recorrentes">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" aria-hidden />}>
      {searchParams.then((params) => (
        <RecurrenceView searchParams={params} />
      ))}
    </Suspense>
  );
}
