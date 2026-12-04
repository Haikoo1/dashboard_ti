import { Suspense } from "react";
import { PrintersSkeleton, PrintersView } from "@/modules/printers/components/printers-view";

export default function ListaImpressorasPage({ searchParams }: PageProps<"/impressoras/lista">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <PrintersView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
