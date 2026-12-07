"use client";
// Escolha dos equipamentos relacionados ao artigo. Cada grupo é uma lista com busca e caixas de marcação;
// a escolha viaja como lista de ids em um campo oculto por grupo.
import { useState } from "react";
import { inputClass } from "@/components/ui/form-dialog";
import { EQUIPMENT_KINDS, EQUIPMENT_LABEL, parseIdList, type EquipmentKind } from "../domain/equipment";
import type { EquipmentChoices } from "../queries/equipment";

type Item = { id: number; label: string; hint?: string };

export function EquipmentPicker({ choices, initial }: { choices: EquipmentChoices; initial: Partial<Record<EquipmentKind, string>> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {EQUIPMENT_KINDS.map((kind) => (
        <Group key={kind} kind={kind} items={choices[kind]} initial={parseIdList(initial[kind]).ids} />
      ))}
    </div>
  );
}

function Group({ kind, items, initial }: { kind: EquipmentKind; items: Item[]; initial: number[] }) {
  const [selected, setSelected] = useState<number[]>(initial);
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLowerCase();
  const visible = needle ? items.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(needle)) : items;
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <fieldset className="min-w-0 rounded-lg border border-border-strong p-3">
      <legend className="px-1 text-xs font-medium text-muted">
        {EQUIPMENT_LABEL[kind]} {selected.length > 0 && <span className="text-gold">({selected.length})</span>}
      </legend>
      <input type="hidden" name={kind} value={selected.join(",")} />
      {items.length === 0 ? (
        <p className="text-xs text-faint">Nada cadastrado ainda.</p>
      ) : (
        <>
          {items.length > 6 && (
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar…"
              aria-label={`Filtrar ${EQUIPMENT_LABEL[kind].toLowerCase()}`}
              className={`${inputClass} mb-2`}
            />
          )}
          <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {visible.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-start gap-2 text-xs text-muted hover:text-text">
                  <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} className="mt-0.5 size-3.5 accent-[var(--gold)]" />
                  <span className="min-w-0">
                    {item.label}
                    {item.hint && <span className="block text-[11px] text-faint">{item.hint}</span>}
                  </span>
                </label>
              </li>
            ))}
            {visible.length === 0 && <li className="text-xs text-faint">Nenhum item encontrado.</li>}
          </ul>
        </>
      )}
    </fieldset>
  );
}
