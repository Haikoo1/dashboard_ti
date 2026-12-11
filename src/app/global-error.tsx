"use client";

// Último recurso: falha no próprio layout do sistema. Substitui a página inteira, por isso
// traz o <html>, o <body> e os estilos.
import { ErrorPanel } from "@/components/ui/error-panel";
import "./globals.css";

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="grid min-h-full place-items-center bg-bg p-4 text-text">
        <title>Erro · Gestão de TI</title>
        <main className="w-full max-w-xl">
          <ErrorPanel title="O sistema encontrou um problema" {...props} />
        </main>
      </body>
    </html>
  );
}
