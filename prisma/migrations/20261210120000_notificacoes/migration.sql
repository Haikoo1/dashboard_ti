-- Notificações internas (Etapa 13). Só adiciona: nenhuma tabela existente é alterada.

-- CreateEnum
CREATE TYPE "tipo_notificacao" AS ENUM ('PR_ATRASADO', 'TONER_SEM_ESTOQUE', 'TONER_BAIXO', 'MANUTENCAO_PARADA');

-- CreateTable
CREATE TABLE "notificacoes" (
    "id" SERIAL NOT NULL,
    "tipo" "tipo_notificacao" NOT NULL,
    "chave" VARCHAR(60) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "detalhe" VARCHAR(300) NOT NULL,
    "link" VARCHAR(200) NOT NULL,
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lida_em" TIMESTAMPTZ(3),
    "resolvida_em" TIMESTAMPTZ(3),

    CONSTRAINT "notificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notificacoes_criada_em_idx" ON "notificacoes"("criada_em");

-- Regras que o Prisma não expressa.
-- Uma só notificação em aberto por motivo; as encerradas ficam como histórico.
CREATE UNIQUE INDEX "notificacoes_chave_aberta_idx" ON "notificacoes"("chave") WHERE "resolvida_em" IS NULL;

-- O link é sempre um endereço do próprio sistema.
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_link_chk" CHECK ("link" LIKE '/%' AND "link" NOT LIKE '//%');
