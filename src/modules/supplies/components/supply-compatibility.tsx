"use client";

// Modelos de impressora compatíveis, na página do suprimento.
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Notice } from "@/modules/people/components/panel-parts";
import { editTrigger, newTrigger } from "@/modules/printers/components/catalog-parts";
import { colorMismatch } from "../domain/rules";
import type { PrinterModelChoices, SupplyDetail } from "../queries/catalog";
import { CompatibilityDialog, modelName } from "./compatibility-dialog";

type Props = {
  supply: Pick<SupplyDetail, "id" | "code" | "color" | "active" | "manufacturer" | "compatibilities">;
  /** Modelos ativos; só chega preenchido para quem pode editar. */
  choices: PrinterModelChoices;
  canEdit: boolean;
};

export function SupplyCompatibility({ supply, choices, canEdit }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const available = choices.filter((m) => !supply.compatibilities.some((c) => c.active && c.printerModelId === m.id));
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      {notice && <Notice message={notice} onClose={() => setNotice(null)} />}
      <div className="p-4 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold">Impressoras compatíveis</h4>
            <p className="mt-0.5 text-[11px] text-faint">A compatibilidade vale para o modelo de impressora.</p>
          </div>
          {canEdit && supply.active && supply.manufacturer.active && available.length > 0 && (
            <CompatibilityDialog toner={supply} printerModels={available} trigger={newTrigger("Adicionar modelo")} onSuccess={setNotice} />
          )}
        </header>
        {supply.compatibilities.length === 0 ? (
          <p className="py-8 text-center text-xs text-faint">Nenhum modelo de impressora registrado.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {supply.compatibilities.map((c) => (
              <li key={c.id} className={cn("flex items-start justify-between gap-3 py-3", !c.active && "opacity-55")}>
                <div className="min-w-0">
                  <p className="text-xs font-medium break-words text-text">
                    {modelName(c.printerModel)}
                    {!c.active && <span className="ml-2 text-faint">compatibilidade desfeita</span>}
                  </p>
                  <p className="mt-1 text-[11px] break-words text-muted">
                    {[`${c.printerModel._count.printers} impressora(s) deste modelo`, c.notes].filter(Boolean).join(" · ")}
                  </p>
                  {c.active && colorMismatch(supply.color, c.printerModel.color) && (
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-warning">
                      <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                      Suprimento colorido em modelo monocromático.
                    </p>
                  )}
                </div>
                {canEdit && <CompatibilityDialog link={c} trigger={editTrigger(`compatibilidade com ${modelName(c.printerModel)}`)} onSuccess={setNotice} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
