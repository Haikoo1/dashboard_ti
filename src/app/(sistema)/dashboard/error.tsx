"use client";

// Tela exibida se algo inesperado falhar ao montar o Dashboard.
// (O caso do banco desligado tem uma orientação própria; ver DatabaseOffline.)
import { ErrorPanel } from "@/components/ui/error-panel";

export default function DashboardError(props: { error: unknown; retry: () => void }) {
  return <ErrorPanel title="Não foi possível carregar o Dashboard" {...props} />;
}
