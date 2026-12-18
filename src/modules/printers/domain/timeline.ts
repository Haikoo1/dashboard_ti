// Descreve os eventos do histórico de uma impressora, com os valores gravados
// em cada um (nomes da época, não os atuais).
import type { PrinterEventType, PrinterStatus } from "@/generated/prisma/enums";
import { CONNECTION_LABEL } from "./labels";
import { MAINTENANCE_STATUS_LABEL, MAINTENANCE_TYPE_LABEL } from "./maintenance";
import { PRINTER_STATUS_LABEL } from "./rules";

export type PrinterHistoryEvent = {
  id: number;
  type: PrinterEventType;
  createdAt: Date;
  actorName: string;
  fromStatus: PrinterStatus | null;
  toStatus: PrinterStatus | null;
  changes: unknown;
  reason: string | null;
};

export type HistoryKind = "cadastro" | "dados" | "movimentacao" | "rede" | "status" | "manutencao";
export type HistoryChange = { label: string; from: string | null; to: string | null };

export const HISTORY_FILTERS = ["tudo", "movimentacoes", "status", "manutencoes", "dados"] as const;
export type HistoryFilter = (typeof HISTORY_FILTERS)[number];
export const HISTORY_FILTER_LABEL: Record<HistoryFilter, string> = { tudo: "Tudo", movimentacoes: "Movimentações e rede", status: "Status", manutencoes: "Manutenções", dados: "Cadastro e dados" };

export const FILTER_TYPES: Record<Exclude<HistoryFilter, "tudo">, PrinterEventType[]> = {
  movimentacoes: ["MOVIMENTACAO", "REDE_ALTERADA"],
  status: ["STATUS_ALTERADO"],
  manutencoes: ["MANUTENCAO_ABERTA", "MANUTENCAO_ATUALIZADA", "MANUTENCAO_CONCLUIDA", "MANUTENCAO_CANCELADA"],
  dados: ["CADASTRO", "DADOS_ALTERADOS"],
};

export function parseHistoryFilter(value: unknown): HistoryFilter {
  return HISTORY_FILTERS.find((f) => f === value) ?? "tudo";
}

const ACTIONS: Record<PrinterEventType, [HistoryKind, string]> = {
  CADASTRO: ["cadastro", "cadastrou a impressora"],
  DADOS_ALTERADOS: ["dados", "alterou os dados cadastrais"],
  MOVIMENTACAO: ["movimentacao", "movimentou a impressora"],
  REDE_ALTERADA: ["rede", "alterou a configuração de rede"],
  STATUS_ALTERADO: ["status", "alterou o status"],
  MANUTENCAO_ABERTA: ["manutencao", "abriu uma manutenção"],
  MANUTENCAO_ATUALIZADA: ["manutencao", "atualizou uma manutenção"],
  MANUTENCAO_CONCLUIDA: ["manutencao", "concluiu uma manutenção"],
  MANUTENCAO_CANCELADA: ["manutencao", "cancelou uma manutenção"],
};

const FIELD_LABEL: Record<string, string> = {
  identificacao: "Identificação",
  modelo: "Modelo",
  numeroSerie: "Número de série",
  patrimonio: "Patrimônio",
  informacoesTecnicas: "Informações técnicas",
  observacoes: "Observações",
  setor: "Setor",
  localizacao: "Localização",
  sala: "Sala",
  responsavel: "Responsável",
  ip: "Endereço IP",
  hostname: "Hostname",
  mac: "Endereço MAC",
  conexao: "Conexão",
  porta: "Protocolo ou porta",
  tipo: "Tipo",
  situacao: "Situação",
  tecnico: "Técnico", // eventos antigos: "responsavel" e "tecnico" continuam exibidos
  problema: "Problema",
  diagnostico: "Diagnóstico",
  solucao: "Solução",
};

export function describePrinterEvent(e: PrinterHistoryEvent) {
  const [kind, action] = ACTIONS[e.type];
  const status = (s: PrinterStatus | null) => (s ? PRINTER_STATUS_LABEL[s] : null);
  const changes: HistoryChange[] =
    e.type === "CADASTRO" || e.type === "STATUS_ALTERADO"
      ? [{ label: "Status", from: status(e.fromStatus), to: status(e.toStatus) }]
      : Object.entries((e.changes ?? {}) as Record<string, { de?: unknown; para?: unknown }>).map(([field, c]) => ({
          label: FIELD_LABEL[field] ?? field,
          from: valueText(field, c.de),
          to: valueText(field, c.para),
        }));
  return { id: e.id, kind, action, changes, reason: e.reason, actorName: e.actorName, createdAt: e.createdAt };
}
export type PrinterTimelineItem = ReturnType<typeof describePrinterEvent>;

/** Campos gravados como código. */
const CODE_LABELS: Record<string, Record<string, string>> = { conexao: CONNECTION_LABEL, tipo: MAINTENANCE_TYPE_LABEL, situacao: MAINTENANCE_STATUS_LABEL };

/** Referências são gravadas como { id, nome }. */
function valueText(field: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "object") return String((value as { nome?: unknown }).nome ?? "—");
  const text = String(value);
  const labels: Record<string, string> | undefined = CODE_LABELS[field];
  return labels?.[text] ?? text;
}
