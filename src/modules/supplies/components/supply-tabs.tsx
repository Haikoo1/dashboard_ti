"use client";

// Abas do módulo Toners. Novas áreas entram aqui conforme forem liberadas.
import { ArrowLeftRight, Boxes, Droplet, LayoutDashboard, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/toners", label: "Visão geral", icon: LayoutDashboard },
  { href: "/toners/modelos", label: "Modelos", icon: Droplet },
  { href: "/toners/estoque", label: "Estoque", icon: Boxes },
  { href: "/toners/movimentacoes", label: "Movimentações", icon: ArrowLeftRight },
  { href: "/toners/instalacoes", label: "Instalações", icon: Wrench },
] as const;

export function SupplyTabs() {
  return <TabsList pathname={usePathname()} />;
}

export function SupplyTabsFallback() {
  return <TabsList pathname={null} />;
}

function TabsList({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Áreas de Toners" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = href === "/toners" ? pathname === href : (pathname?.startsWith(href) ?? false);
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
