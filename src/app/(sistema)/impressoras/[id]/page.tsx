import { Suspense } from "react";
import { PrinterDetailView } from "@/modules/printers/components/printer-detail-view";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";

export default function ImpressoraPage({ params, searchParams }: PageProps<"/impressoras/[id]">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {Promise.all([params, searchParams]).then(([{ id }, query]) => (
          <PrinterDetailView id={id} searchParams={query} />
        ))}
      </Suspense>
    </div>
  );
}
