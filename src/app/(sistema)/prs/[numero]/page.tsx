import type { Metadata } from "next";
import { Suspense } from "react";
import { TicketDetailSkeleton, TicketDetailView } from "@/modules/tickets/components/ticket-detail-view";
import { parseTicketNumber } from "@/modules/tickets/queries/detail";

export async function generateMetadata({ params }: PageProps<"/prs/[numero]">): Promise<Metadata> {
  const { numero } = await params;
  return { title: parseTicketNumber(numero) ?? "PR não encontrado" };
}

// Detalhes de um PR. O número vem do endereço: /prs/PR-2026-0001.
// "?criado=1" mostra a confirmação logo após a abertura.
export default function PrDetailPage({ params, searchParams }: PageProps<"/prs/[numero]">) {
  return (
    <div className="animate-fade-up">
      <Suspense fallback={<TicketDetailSkeleton />}>
        {Promise.all([params, searchParams]).then(([{ numero }, query]) => (
          <TicketDetailView number={numero} created={query.criado === "1"} />
        ))}
      </Suspense>
    </div>
  );
}
