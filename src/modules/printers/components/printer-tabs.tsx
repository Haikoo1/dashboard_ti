"use client";

// Abas do módulo Impressoras. Novas áreas entram aqui conforme forem liberadas.
import { BookOpen, LayoutDashboard, List } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/impressoras", label: "Visão geral", icon: LayoutDashboard },
  { href: "/impressoras/lista", label: "Equipamentos", icon: List },
  { href: "/impressoras/catalogo", label: "Catálogo", icon: BookOpen },
] as const;

export function PrinterTabs() {
  return <TabsList pathname={usePathname()} />;
}

export function PrinterTabsFallback() {
  return <TabsList pathname={null} />;
}

/** Cadastro e detalhes pertencem à aba Equipamentos. */
function activeHref(pathname: string) {
  if (pathname === "/impressoras") return "/impressoras";
  return pathname.startsWith("/impressoras/catalogo") ? "/impressoras/catalogo" : "/impressoras/lista";
}

function TabsList({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Áreas de Impressoras" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = pathname !== null && activeHref(pathname) === href;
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
