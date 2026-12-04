import type { Metadata } from "next";
import { Suspense } from "react";
import { PrinterTabs, PrinterTabsFallback } from "@/modules/printers/components/printer-tabs";

export const metadata: Metadata = { title: "Impressoras" };

export default function ImpressorasLayout({ children }: LayoutProps<"/impressoras">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Impressoras</h2>
        <p className="mt-0.5 text-sm text-muted">Equipamentos de impressão: identificação, localização, rede e situação.</p>
      </div>
      <Suspense fallback={<PrinterTabsFallback />}>
        <PrinterTabs />
      </Suspense>
      {children}
    </div>
  );
}
