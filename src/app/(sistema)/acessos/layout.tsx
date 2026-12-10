import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessTabsFallback } from "@/modules/access/components/access-tabs";
import { AccessTabsGate } from "@/modules/access/components/access-tabs-gate";

export const metadata: Metadata = { title: "Acessos" };

export default function AccessLayout({ children }: LayoutProps<"/acessos">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Acessos</h2>
        <p className="mt-0.5 text-sm text-muted">Cofre de credenciais da equipe de TI: cada abertura, cópia e alteração fica registrada.</p>
      </div>
      <Suspense fallback={<AccessTabsFallback />}>
        <AccessTabsGate />
      </Suspense>
      {children}
    </div>
  );
}
