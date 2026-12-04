// Leitura do histórico do cadastro: transforma o JSON gravado em linhas "campo: antes → depois".
import type { PrintTechnology, SupplyOrigin, SupplyType, TonerColor } from "@/generated/prisma/enums";
import { TECHNOLOGY_LABEL, TONER_COLOR_LABEL } from "@/modules/printers/domain/labels";
import { SUPPLY_ORIGIN_LABEL, SUPPLY_TYPE_LABEL } from "./labels";

type Value = string | number | null;

const from = (labels: Record<string, string>) => (v: Value) => labels[String(v)] ?? String(v);
const text = (v: Value) => String(v);

/** A ordem daqui é a ordem de exibição (o banco não preserva a das chaves). */
const FIELDS = {
  nome: ["Nome", text],
  fabricante: ["Fabricante", text],
  codigo: ["Código", text],
  tipo: ["Tipo", from(SUPPLY_TYPE_LABEL satisfies Record<SupplyType, string>)],
  cor: ["Cor", from(TONER_COLOR_LABEL satisfies Record<TonerColor, string>)],
  tecnologia: ["Tecnologia", from(TECHNOLOGY_LABEL satisfies Record<PrintTechnology, string>)],
  origem: ["Origem", from(SUPPLY_ORIGIN_LABEL satisfies Record<SupplyOrigin, string>)],
  capacidade: ["Capacidade", text],
  rendimento: ["Rendimento (páginas)", (v: Value) => Number(v).toLocaleString("pt-BR")],
  descricao: ["Descrição", text],
  observacoes: ["Observações", text],
  minimo: ["Estoque mínimo", text],
  unidade: ["Unidade", text],
  local: ["Local de armazenamento", text],
} satisfies Record<string, [string, (v: Value) => string]>;

export type SupplyChanges = Partial<Record<keyof typeof FIELDS, { de: Value; para: Value }>>;

export function describeChanges(changes: unknown) {
  if (!changes || typeof changes !== "object") return [];
  const stored = changes as SupplyChanges;
  return (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).flatMap((key) => {
    const change = stored[key];
    if (!change) return [];
    const [label, format] = FIELDS[key];
    const show = (v: Value) => (v === null ? "—" : format(v));
    return [{ label, from: show(change.de), to: show(change.para) }];
  });
}
