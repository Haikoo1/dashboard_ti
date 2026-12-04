import { Suspense } from "react";
import { PrinterFormView } from "@/modules/printers/components/printer-form-view";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";

export default function EditarImpressoraPage({ params }: PageProps<"/impressoras/[id]/editar">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {params.then(({ id }) => (
          <PrinterFormView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
