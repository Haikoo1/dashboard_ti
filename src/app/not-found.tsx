// Endereço que não existe no sistema.
import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <section className="w-full max-w-xl rounded-2xl border border-border bg-surface px-6 py-10 text-center sm:px-10">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-gold-line bg-gold-soft text-gold">
          <SearchX className="size-7" strokeWidth={1.6} aria-hidden />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Página não encontrada</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">O endereço não existe ou o item foi removido.</p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-bg transition-colors hover:bg-gold-bright"
        >
          Voltar ao Dashboard
        </Link>
      </section>
    </main>
  );
}
