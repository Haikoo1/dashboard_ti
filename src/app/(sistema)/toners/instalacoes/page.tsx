import { Suspense } from "react";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";
import { InstallationsView } from "@/modules/supplies/components/installations-view";

export default function InstalacoesPage({ searchParams }: PageProps<"/toners/instalacoes">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<PrintersSkeleton />}>
        {searchParams.then((params) => (
          <InstallationsView searchParams={params} />
        ))}
      </Suspense>
    </div>
  );
}
