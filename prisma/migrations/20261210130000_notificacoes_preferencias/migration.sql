-- Preferências das notificações: uma linha para cada tipo DESLIGADO (sem linha = ligado).
-- Só acrescenta uma tabela; não altera dados existentes.
CREATE TABLE "notificacoes_desativadas" (
  "tipo" "tipo_notificacao" NOT NULL,
  "desativada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notificacoes_desativadas_pkey" PRIMARY KEY ("tipo")
);
