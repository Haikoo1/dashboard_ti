"use client";

// Tela exibida se algo inesperado falhar em qualquer página do sistema. O menu continua no lugar.
import { ErrorPanel } from "@/components/ui/error-panel";

export default function SystemError(props: { error: unknown; retry: () => void }) {
  return <ErrorPanel title="Não foi possível carregar esta página" {...props} />;
}
