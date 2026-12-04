import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { InstallationFormView } from "@/modules/supplies/components/installation-form-view";

export default function NovaInstalacaoPage({ searchParams }: PageProps<"/toners/instalacoes/nova">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <InstallationFormView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
