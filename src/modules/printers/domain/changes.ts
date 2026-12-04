// Compara a impressora antes e depois de uma edição e separa as diferenças
// nos eventos do histórico (com os valores anteriores e posteriores).
import type { PrinterConnection } from "@/generated/prisma/enums";

export type Ref = { id: number; nome: string };

export type PrinterSnapshot = {
  name: string;
  model: Ref;
  serialNumber: string | null;
  assetTag: string | null;
  sector: Ref;
  location: string | null;
  room: string | null;
  responsible: Ref | null;
  ipAddress: string | null;
  hostname: string | null;
  macAddress: string | null;
  connection: PrinterConnection | null;
  port: string | null;
  technicalInfo: string | null;
  notes: string | null;
};

export type ChangeEventType = "DADOS_ALTERADOS" | "MOVIMENTACAO" | "REDE_ALTERADA";
type Value = string | Ref | null;
export type Changes = Record<string, { de: Value; para: Value }>;

type Field = [key: keyof PrinterSnapshot, label: string];

/** Identificação: só o administrador altera. */
const IDENTIFICATION: Field[] = [
  ["name", "identificacao"],
  ["model", "modelo"],
  ["serialNumber", "numeroSerie"],
  ["assetTag", "patrimonio"],
];

const GROUPS: [ChangeEventType, Field[]][] = [
  ["DADOS_ALTERADOS", [...IDENTIFICATION, ["technicalInfo", "informacoesTecnicas"], ["notes", "observacoes"]]],
  [
    "MOVIMENTACAO",
    [
      ["sector", "setor"],
      ["location", "localizacao"],
      ["room", "sala"],
      ["responsible", "responsavel"],
    ],
  ],
  [
    "REDE_ALTERADA",
    [
      ["ipAddress", "ip"],
      ["hostname", "hostname"],
      ["macAddress", "mac"],
      ["connection", "conexao"],
      ["port", "porta"],
    ],
  ],
];

const keyOf = (v: Value) => (v !== null && typeof v === "object" ? v.id : v);

export function diffPrinter(before: PrinterSnapshot, after: PrinterSnapshot) {
  const events: { type: ChangeEventType; changes: Changes }[] = [];
  for (const [type, fields] of GROUPS) {
    const changes: Changes = {};
    for (const [key, label] of fields) {
      if (keyOf(before[key]) !== keyOf(after[key])) changes[label] = { de: before[key], para: after[key] };
    }
    if (Object.keys(changes).length > 0) events.push({ type, changes });
  }
  const identificationChanged = IDENTIFICATION.some(([key]) => keyOf(before[key]) !== keyOf(after[key]));
  return { events, identificationChanged };
}
