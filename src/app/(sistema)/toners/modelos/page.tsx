import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { SupplyListView } from "@/modules/supplies/components/supply-list-view";

export default function ModelosDeSuprimentoPage({ searchParams }: PageProps<"/toners/modelos">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <SupplyListView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
