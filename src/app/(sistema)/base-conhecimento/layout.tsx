import type { Metadata } from "next";
import { Suspense } from "react";
import { KnowledgeTabs, KnowledgeTabsFallback } from "@/modules/knowledge/components/knowledge-tabs";

export const metadata: Metadata = { title: "Base de Conhecimento" };

export default function KnowledgeLayout({ children }: LayoutProps<"/base-conhecimento">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Base de Conhecimento</h2>
        <p className="mt-0.5 text-sm text-muted">Tutoriais, procedimentos e soluções da equipe de TI, reunidos em um só lugar.</p>
      </div>
      <Suspense fallback={<KnowledgeTabsFallback />}>
        <KnowledgeTabs />
      </Suspense>
      {children}
    </div>
  );
}
