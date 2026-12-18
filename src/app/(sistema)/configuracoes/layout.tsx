import type { Metadata } from "next";

export const metadata: Metadata = { title: "Configurações" };

// Cadastros usados nos PRs, nas impressoras e nos suprimentos.
export default function ConfiguracoesLayout({ children }: LayoutProps<"/configuracoes">) {
  return (
    <div className="animate-fade-up space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Setores</h2>
        <p className="mt-0.5 text-sm text-muted">Áreas da empresa: de onde vêm os pedidos e onde ficam as impressoras. Setor fora de uso é desativado.</p>
      </div>
      {children}
    </div>
  );
}
