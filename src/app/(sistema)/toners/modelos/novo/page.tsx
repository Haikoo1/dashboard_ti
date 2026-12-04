import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { SupplyFormView } from "@/modules/supplies/components/supply-form-view";

export default function NovoSuprimentoPage() {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        <SupplyFormView />
      </Suspense>
    </div>
  );
}
