"use client";

// Aba Suprimentos: toners compatíveis com o modelo da impressora.
import { Droplet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/modules/people/components/panel-parts";
import { tonerColorLabel } from "../domain/labels";
import { SituationBadge } from "@/modules/supplies/components/situation-badge";
import { stockSituation, unitLabel } from "@/modules/supplies/domain/stock";
import type { PrinterSupplies as Supplies, getTonerChoices } from "../queries/catalog";
import { editTrigger, newTrigger } from "./catalog-parts";
import { CompatibilityDialog, modelName, tonerName } from "@/modules/supplies/components/compatibility-dialog";

type Props = {
  model: { id: number; name: string; active: boolean; manufacturer: { name: string } };
  supplies: Supplies;
  /** Toners ativos; só chega preenchido para quem pode editar. */
  choices: Awaited<ReturnType<typeof getTonerChoices>>;
  canEdit: boolean;
};

export function PrinterSupplies({ model, supplies, choices, canEdit }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const available = choices.filter((t) => !supplies.some((s) => s.tonerModelId === t.id));
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      {notice && <Notice message={notice} onClose={() => setNotice(null)} />}
      <div className="p-4 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <Droplet className="size-4 text-gold" aria-hidden />
              Toners compatíveis
            </h4>
            <p className="mt-0.5 text-[11px] text-faint">Definidos pelo modelo {modelName(model)}.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/toners/modelos" className="rounded-lg border border-border-strong px-3.5 py-2 text-xs font-medium text-muted hover:border-gold-line hover:text-text">
              Ver modelos de toner
            </Link>
            {canEdit && model.active && available.length > 0 && (
              <CompatibilityDialog printerModel={model} toners={available} trigger={newTrigger("Adicionar toner")} onSuccess={setNotice} />
            )}
          </div>
        </header>
        {supplies.length === 0 ? (
          <p className="py-8 text-center text-xs text-faint">
            Nenhum toner compatível registrado para este modelo.
            {canEdit && choices.length === 0 ? " Cadastre os toners no módulo Toners." : ""}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {supplies.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium break-words text-text">
                    <Link href={`/toners/modelos/${s.tonerModelId}`} className="hover:text-gold">
                      {tonerName(s.tonerModel)}
                    </Link>
                    {!s.tonerModel.active && <span className="ml-2 text-warning">toner inativo</span>}
                  </p>
                  {s.tonerModel.stock && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      Saldo: <strong className="text-text">{s.tonerModel.stock.quantity} {unitLabel(s.tonerModel.stock.unit, s.tonerModel.stock.quantity)}</strong>
                      <SituationBadge situation={stockSituation({ active: s.tonerModel.active, ...s.tonerModel.stock })} />
                    </p>
                  )}
                  <p className="mt-1 text-[11px] break-words text-muted">
                    {[
                      tonerColorLabel(s.tonerModel.color),
                      s.tonerModel.yieldPages ? `${s.tonerModel.yieldPages.toLocaleString("pt-BR")} páginas` : null,
                      s.tonerModel.description,
                      s.notes,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {canEdit && <CompatibilityDialog link={s} trigger={editTrigger(`compatibilidade de ${tonerName(s.tonerModel)}`)} onSuccess={setNotice} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
