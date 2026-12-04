import { Suspense } from "react";
import { CatalogView } from "@/modules/printers/components/catalog-view";
import { PrintersSkeleton } from "@/modules/printers/components/printers-view";

export default function CatalogoPage() {
  return (
    <Suspense fallback={<PrintersSkeleton />}>
      <CatalogView />
    </Suspense>
  );
}
