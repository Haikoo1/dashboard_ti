"use client";

// Abas do módulo Histórico. Novas áreas entram aqui conforme forem liberadas.
import { BarChart3, Lightbulb, Repeat, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/historico", label: "Consulta", icon: Search },
  { href: "/historico/solucoes", label: "Soluções", icon: Lightbulb },
  { href: "/historico/recorrentes", label: "Recorrentes", icon: Repeat },
  { href: "/historico/estatisticas", label: "Estatísticas", icon: BarChart3 },
] as const;

/** Rotas das abas que não são a consulta (para a consulta não ficar ativa nelas). */
const OTHER_TABS: string[] = TABS.filter((t) => t.href !== "/historico").map((t) => t.href);

export function HistoryTabs() {
  return <TabsList pathname={usePathname()} />;
}

/** Versão sem destaque, usada enquanto o endereço ainda não é conhecido (rotas com parâmetro). */
export function HistoryTabsFallback() {
  return <TabsList pathname={null} />;
}

function TabsList({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Áreas do Histórico" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border no-scrollbar">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active =
          pathname !== null &&
          (href === "/historico"
            ? pathname.startsWith("/historico") && !OTHER_TABS.some((o) => pathname.startsWith(o))
            : pathname.startsWith(href));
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
