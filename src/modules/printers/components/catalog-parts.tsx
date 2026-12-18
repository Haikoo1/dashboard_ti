"use client";

// Peças dos cadastros do módulo: botões, tabela e a caixa "Ativo".
import { Pencil, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { StatusBadge } from "@/modules/people/components/panel-parts";

export type Trigger = { content: ReactNode; className: string; ariaLabel?: string };
export type DialogProps = { trigger: Trigger; onSuccess: (message: string) => void };

export const newTrigger = (label: string): Trigger => ({
  className: "inline-flex items-center gap-2 rounded-lg bg-gold px-3.5 py-2 text-xs font-semibold text-bg transition-colors hover:bg-gold-bright",
  content: (
    <>
      <Plus className="size-4" aria-hidden />
      {label}
    </>
  ),
});
export const editTrigger = (name: string): Trigger => ({
  className: "rounded-md p-1.5 text-faint transition-colors hover:bg-surface-3 hover:text-text",
  ariaLabel: `Editar ${name}`,
  content: <Pencil className="size-3.5" />,
});

export function Panel({ title, action, empty, head, children }: { title: string; action: ReactNode; empty: string | null; head: string[]; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </header>
      {empty ? (
        <p className="px-6 py-10 text-center text-xs text-faint">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="text-faint">
              <tr className="border-b border-border">
                {head.map((h) => (
                  <th key={h} className="px-3 py-2.5 font-medium first:pl-4 sm:first:pl-5">
                    {h}
                  </th>
                ))}
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Row({ cells, active, children }: { cells: (string | number)[]; active: boolean; children: ReactNode }) {
  return (
    <tr className={cn("border-b border-border/60 last:border-0", !active && "opacity-55")}>
      {cells.map((c, i) => (
        <td key={i} className="px-3 py-2.5 text-muted first:pl-4 first:font-medium first:text-text sm:first:pl-5">
          {c}
        </td>
      ))}
      <td className="px-3 py-2.5">
        <StatusBadge active={active} />
      </td>
      <td className="py-2.5 pr-4 sm:pr-5">
        <div className="flex justify-end gap-1">{children}</div>
      </td>
    </tr>
  );
}

export function ActiveCheckbox({ checked }: { checked: boolean }) {
  return (
    <label className="flex items-center gap-2.5 text-xs text-muted">
      <input type="checkbox" name="active" defaultChecked={checked} className="size-4 accent-[var(--gold)]" />
      Ativo <span className="text-faint">(inativos não são oferecidos em novos cadastros)</span>
    </label>
  );
}
