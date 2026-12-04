import type { Metadata } from "next";
import { Suspense } from "react";
import { SupplyTabs, SupplyTabsFallback } from "@/modules/supplies/components/supply-tabs";

export const metadata: Metadata = { title: "Toners" };

export default function TonersLayout({ children }: LayoutProps<"/toners">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Toners</h2>
        <p className="mt-0.5 text-sm text-muted">Toners e outros suprimentos: modelos, estoque, movimentações e compatibilidade com as impressoras.</p>
      </div>
      <Suspense fallback={<SupplyTabsFallback />}>
        <SupplyTabs />
      </Suspense>
      {children}
    </div>
  );
}
