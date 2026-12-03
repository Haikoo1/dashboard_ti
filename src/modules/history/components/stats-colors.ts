// Cores das séries das estatísticas do Histórico (mesmas do Dashboard para
// registrados e concluídos). Fica fora do arquivo "use client" dos gráficos
// para poder ser usada também pelos componentes do servidor.
export const STATS_COLOR = {
  registered: "#3987e5",
  concluded: "#c98500",
  cancelled: "#8b8f99",
  reopened: "#e0663d",
  sla: "#3fb27f",
} as const;
