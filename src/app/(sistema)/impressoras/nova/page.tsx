import { Suspense } from "react";
import { PrinterFormView } from "@/modules/printers/components/printer-form-view";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";

export default function NovaImpressoraPage() {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        <PrinterFormView />
      </Suspense>
    </div>
  );
}
