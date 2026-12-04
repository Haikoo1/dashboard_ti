import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { SupplyDetailView } from "@/modules/supplies/components/supply-detail-view";

export default function SuprimentoPage({ params, searchParams }: PageProps<"/toners/modelos/[id]">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {Promise.all([params, searchParams]).then(([{ id }, query]) => (
          <SupplyDetailView id={id} saved={query.salvo === "1"} />
        ))}
      </Suspense>
    </div>
  );
}
