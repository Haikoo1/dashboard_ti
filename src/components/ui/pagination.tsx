// Paginação das listagens (PRs e Histórico): "Mostrando 1–20 de 340" e as páginas.
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/modules/dashboard/domain/format";

type Props = {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  /** Endereço de cada página (mantém os filtros atuais). */
  href: (page: number) => string;
  /** Nome dos itens no plural, ex.: "PRs". */
  noun?: string;
};

export function Pagination({ page, pageCount, pageSize, total, href, noun = "PRs" }: Props) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const pages = pageWindow(page, pageCount);

  return (
    <nav aria-label="Paginação" className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs sm:flex-row sm:px-5">
      <p className="text-faint">
        Mostrando <span className="text-muted">{formatNumber(first)}</span>–<span className="text-muted">{formatNumber(last)}</span> de{" "}
        <span className="text-muted">{formatNumber(total)}</span> {noun}
      </p>
      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <PageLink href={href(page - 1)} disabled={page === 1} label="Página anterior">
            <ChevronLeft className="size-4" />
          </PageLink>
          {pages.map((p, i) =>
            p === null ? (
              <span key={`gap-${i}`} className="px-1 text-faint">
                …
              </span>
            ) : (
              <PageLink key={p} href={href(p)} current={p === page} label={`Página ${p}`}>
                {p}
              </PageLink>
            ),
          )}
          <PageLink href={href(page + 1)} disabled={page === pageCount} label="Próxima página">
            <ChevronRight className="size-4" />
          </PageLink>
        </div>
      )}
    </nav>
  );
}

function PageLink({
  href,
  disabled,
  current,
  label,
  children,
}: {
  href: string;
  disabled?: boolean;
  current?: boolean;
  label: string;
  children: ReactNode;
}) {
  const cls = "grid h-8 min-w-8 place-items-center rounded-lg px-2 font-medium transition-colors";
  if (disabled) {
    return (
      <span aria-disabled className={cn(cls, "text-faint/50")} aria-label={label}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      className={cn(cls, current ? "bg-gold-soft text-gold-bright ring-1 ring-gold-line" : "text-muted hover:bg-surface-2 hover:text-text")}
    >
      {children}
    </Link>
  );
}

/** Páginas exibidas: primeira, última e vizinhas da atual, com "…" nos saltos. */
export function pageWindow(page: number, pageCount: number): (number | null)[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pageCount));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}
