"use client";

// Abas da Base de Conhecimento. Novas áreas entram aqui conforme forem liberadas.
import { BookOpen, ClipboardCheck, FolderTree, LayoutDashboard, Layers, Tags } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/base-conhecimento", label: "Início", icon: LayoutDashboard },
  { href: "/base-conhecimento/artigos", label: "Artigos", icon: BookOpen },
  { href: "/base-conhecimento/revisao", label: "Revisão", icon: ClipboardCheck },
  { href: "/base-conhecimento/categorias", label: "Categorias", icon: FolderTree },
  { href: "/base-conhecimento/tipos", label: "Tipos", icon: Layers },
  { href: "/base-conhecimento/tags", label: "Tags", icon: Tags },
] as const;

export function KnowledgeTabs() {
  return <TabsList pathname={usePathname()} />;
}

export function KnowledgeTabsFallback() {
  return <TabsList pathname={null} />;
}

function TabsList({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Áreas da Base de Conhecimento" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = href === "/base-conhecimento" ? pathname === href : (pathname?.startsWith(href) ?? false);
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
