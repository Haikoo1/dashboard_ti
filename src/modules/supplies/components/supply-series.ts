// Séries do gráfico mensal (mesmas cores já validadas do Dashboard). Fora do arquivo
// "use client" para a legenda e a tabela do servidor também usarem.
import { SERIES_COLOR } from "@/modules/dashboard/components/chart-colors";

export const SUPPLY_SERIES = [
  { key: "entries", label: "Entradas (compra e reposição)", color: SERIES_COLOR.opened },
  { key: "consumed", label: "Consumo (instalações)", color: SERIES_COLOR.concluded },
] as const;
