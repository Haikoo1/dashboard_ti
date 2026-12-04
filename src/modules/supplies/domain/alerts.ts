// Alertas de suprimentos: função pura sobre os fatos já apurados, sem gravar nem enviar nada.
// Fica separada das consultas para poder alimentar notificações no futuro.
import { stockSituation } from "./stock";

export const CONSUMPTION_DAYS = 30;
export const BASE_DAYS = 90;
export const CONSUMPTION_FACTOR = 1.5;
export const CONSUMPTION_MIN_UNITS = 3;
export const FREQUENT_MOVEMENTS = 10;

export const ALERT_KINDS = ["SEM_ESTOQUE", "BAIXO", "INATIVO_ASSOCIADO", "CONSUMO_ELEVADO", "MOVIMENTACAO_FREQUENTE"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_LABEL: Record<AlertKind, string> = {
  SEM_ESTOQUE: "Sem estoque",
  BAIXO: "Abaixo do mínimo",
  INATIVO_ASSOCIADO: "Inativo em uso",
  CONSUMO_ELEVADO: "Consumo elevado",
  MOVIMENTACAO_FREQUENTE: "Movimentação frequente",
};

export type SupplyFacts = {
  supplyId: number;
  active: boolean;
  quantity: number;
  minimum: number;
  /** Compatibilidades ativas. */
  compatibleModels: number;
  /** Instalações em uso. */
  installedUnits: number;
  /** Consumo nos últimos 30 dias. */
  recent: number;
  /** Consumo nos 90 dias anteriores a esses 30. */
  previous: number;
  /** Havia registro antes dos últimos 30 dias, ou seja, existe base de comparação. */
  hasHistory: boolean;
  /** Movimentações registradas nos últimos 30 dias. */
  movements: number;
};

export type Alert = { supplyId: number; kind: AlertKind; detail: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function alertsOf(f: SupplyFacts): Alert[] {
  const found: Alert[] = [];
  const add = (kind: AlertKind, detail: string) => found.push({ supplyId: f.supplyId, kind, detail });
  const situation = stockSituation(f);
  if (situation === "SEM_ESTOQUE") add("SEM_ESTOQUE", f.minimum > 0 ? `Saldo zerado (mínimo ${f.minimum})` : "Saldo zerado");
  if (situation === "BAIXO") add("BAIXO", `Saldo ${f.quantity}, mínimo ${f.minimum}`);
  if (!f.active && (f.compatibleModels > 0 || f.installedUnits > 0)) {
    const links = [
      f.compatibleModels > 0 && plural(f.compatibleModels, "compatibilidade ativa", "compatibilidades ativas"),
      f.installedUnits > 0 && plural(f.installedUnits, "instalação em uso", "instalações em uso"),
    ];
    add("INATIVO_ASSOCIADO", links.filter(Boolean).join(" · "));
  }
  const average = f.previous / (BASE_DAYS / CONSUMPTION_DAYS);
  if (f.hasHistory && f.recent >= CONSUMPTION_MIN_UNITS && f.recent > average * CONSUMPTION_FACTOR) {
    add("CONSUMO_ELEVADO", `${f.recent} consumidas em ${CONSUMPTION_DAYS} dias (média anterior: ${average.toLocaleString("pt-BR", { maximumFractionDigits: 1 })})`);
  }
  if (f.movements >= FREQUENT_MOVEMENTS) add("MOVIMENTACAO_FREQUENTE", `${f.movements} movimentações em ${CONSUMPTION_DAYS} dias`);
  return found;
}

/** Todos os alertas, dos mais urgentes para os menos. */
export const buildAlerts = (facts: SupplyFacts[]) => facts.flatMap(alertsOf).sort((a, b) => ALERT_KINDS.indexOf(a.kind) - ALERT_KINDS.indexOf(b.kind) || a.supplyId - b.supplyId);
