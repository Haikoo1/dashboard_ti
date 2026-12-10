"use client";

// Abas do cofre de acessos.
import { FolderTree, History, KeyRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/acessos", label: "Acessos", icon: KeyRound },
  { href: "/acessos/categorias", label: "Categorias", icon: FolderTree },
  { href: "/acessos/historico", label: "Histórico", icon: History },
] as const;

/** A aba "Histórico" só aparece para quem pode vê-lo (o servidor confere de novo na página). */
export function AccessTabs({ showHistory }: { showHistory: boolean }) {
  return <TabsList pathname={usePathname()} showHistory={showHistory} />;
}

export function AccessTabsFallback() {
  return <TabsList pathname={null} showHistory={false} />;
}

function TabsList({ pathname, showHistory }: { pathname: string | null; showHistory: boolean }) {
  const tabs = TABS.filter((t) => showHistory || t.href !== "/acessos/historico");
  return (
    <nav aria-label="Áreas do cofre de acessos" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
      {tabs.map(({ href, label, icon: Icon }) => {
        // "Acessos" também vale para o detalhe, o cadastro e a edição (tudo que não é das outras abas).
        const other = TABS.filter((t) => t.href !== "/acessos").some((t) => pathname?.startsWith(t.href));
        const active = href === "/acessos" ? pathname !== null && pathname.startsWith("/acessos") && !other : (pathname?.startsWith(href) ?? false);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors",
              active ? "border-gold text-text" : "border-transparent text-muted hover:text-text",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
