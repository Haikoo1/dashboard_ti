import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { StockView } from "@/modules/supplies/components/stock-view";

export default function EstoqueDeSuprimentosPage({ searchParams }: PageProps<"/toners/estoque">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <StockView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
