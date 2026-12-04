import { Suspense } from "react";
import { PrintersOverview, PrintersOverviewSkeleton } from "@/modules/printers/components/printers-overview";

export default function ImpressorasPage() {
  return (
    <Suspense fallback={<PrintersOverviewSkeleton />}>
      <PrintersOverview />
    </Suspense>
  );
}
