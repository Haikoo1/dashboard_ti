import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { MovementsView } from "@/modules/supplies/components/movements-view";

export default function MovimentacoesDeEstoquePage({ searchParams }: PageProps<"/toners/movimentacoes">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <MovementsView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
