import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { SupplyFormView } from "@/modules/supplies/components/supply-form-view";

export default function EditarSuprimentoPage({ params }: PageProps<"/toners/modelos/[id]/editar">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {params.then(({ id }) => (
          <SupplyFormView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
