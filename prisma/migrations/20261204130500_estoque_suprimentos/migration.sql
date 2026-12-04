-- CreateEnum
CREATE TYPE "tipo_suprimento" AS ENUM ('TONER', 'CARTUCHO_TINTA', 'CILINDRO', 'UNIDADE_IMAGEM', 'KIT_MANUTENCAO', 'OUTRO');

-- CreateEnum
CREATE TYPE "origem_suprimento" AS ENUM ('ORIGINAL', 'COMPATIVEL');

-- CreateEnum
CREATE TYPE "tipo_movimentacao" AS ENUM ('SALDO_INICIAL', 'ENTRADA_COMPRA', 'ENTRADA_REPOSICAO', 'DEVOLUCAO_ESTOQUE', 'AJUSTE_ENTRADA', 'ENTRADA_OUTRA', 'SAIDA_INSTALACAO', 'SAIDA_TRANSFERENCIA', 'DEVOLUCAO_FORNECEDOR', 'AJUSTE_SAIDA', 'DESCARTE', 'SAIDA_OUTRA', 'ESTORNO');

-- CreateEnum
CREATE TYPE "motivo_descarte" AS ENUM ('DEFEITO', 'DANIFICADO', 'VENCIDO', 'INCOMPATIVEL', 'OUTRO');

-- CreateEnum
CREATE TYPE "motivo_retirada" AS ENUM ('ESGOTADO', 'DEFEITO', 'DANIFICADO', 'INCOMPATIVEL', 'OUTRO');

-- CreateEnum
CREATE TYPE "destino_retirada" AS ENUM ('DESCARTADO', 'DEVOLVIDO_ESTOQUE', 'DEVOLVIDO_FORNECEDOR', 'OUTRO');

-- CreateEnum
CREATE TYPE "tipo_evento_suprimento" AS ENUM ('CADASTRO', 'DADOS_ALTERADOS', 'ESTOQUE_CONFIGURADO', 'ATIVADO', 'DESATIVADO');

-- AlterTable
ALTER TABLE "modelos_toner" ADD COLUMN     "capacidade" VARCHAR(100),
ADD COLUMN     "nome" VARCHAR(100),
ADD COLUMN     "observacoes" TEXT,
ADD COLUMN     "origem" "origem_suprimento",
ADD COLUMN     "tecnologia" "tecnologia_impressao",
ADD COLUMN     "tipo" "tipo_suprimento" NOT NULL DEFAULT 'TONER',
ALTER COLUMN "cor" DROP NOT NULL;

-- CreateTable
CREATE TABLE "estoque_suprimentos" (
    "id" SERIAL NOT NULL,
    "suprimento_id" INTEGER NOT NULL,
    "quantidade" INTEGER NOT NULL DEFAULT 0,
    "quantidade_minima" INTEGER NOT NULL DEFAULT 0,
    "unidade" VARCHAR(30) NOT NULL DEFAULT 'unidade',
    "local_armazenamento" VARCHAR(150),
    "ultima_movimentacao_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "estoque_suprimentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentacoes_estoque" (
    "id" SERIAL NOT NULL,
    "suprimento_id" INTEGER NOT NULL,
    "tipo" "tipo_movimentacao" NOT NULL,
    "quantidade" INTEGER NOT NULL,
    "saldo_anterior" INTEGER NOT NULL,
    "saldo_posterior" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario_id" INTEGER NOT NULL,
    "justificativa" TEXT,
    "motivo_descarte" "motivo_descarte",
    "destino" VARCHAR(200),
    "impressora_id" INTEGER,
    "setor_id" INTEGER,
    "pr_id" INTEGER,
    "instalacao_id" INTEGER,
    "estorna_id" INTEGER,
    "observacoes" TEXT,

    CONSTRAINT "movimentacoes_estoque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instalacoes_suprimento" (
    "id" SERIAL NOT NULL,
    "impressora_id" INTEGER NOT NULL,
    "suprimento_id" INTEGER NOT NULL,
    "setor_id" INTEGER NOT NULL,
    "quantidade" INTEGER NOT NULL,
    "instalada_em" TIMESTAMPTZ(3) NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responsavel_id" INTEGER NOT NULL,
    "registrado_por_id" INTEGER NOT NULL,
    "pr_id" INTEGER,
    "observacoes" TEXT,
    "retirada_em" TIMESTAMPTZ(3),
    "retirada_por_id" INTEGER,
    "motivo_retirada" "motivo_retirada",
    "destino_retirada" "destino_retirada",
    "observacoes_retirada" TEXT,
    "substituida_por_id" INTEGER,
    "anulada_em" TIMESTAMPTZ(3),
    "anulada_por_id" INTEGER,
    "motivo_anulacao" TEXT,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "instalacoes_suprimento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suprimento_eventos" (
    "id" SERIAL NOT NULL,
    "suprimento_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "tipo_evento_suprimento" NOT NULL,
    "alteracoes" JSONB,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suprimento_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "estoque_suprimentos_suprimento_id_key" ON "estoque_suprimentos"("suprimento_id");

-- CreateIndex
CREATE UNIQUE INDEX "movimentacoes_estoque_estorna_id_key" ON "movimentacoes_estoque"("estorna_id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_suprimento_id_id_idx" ON "movimentacoes_estoque"("suprimento_id", "id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_criado_em_idx" ON "movimentacoes_estoque"("criado_em");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_tipo_criado_em_idx" ON "movimentacoes_estoque"("tipo", "criado_em");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_impressora_id_criado_em_idx" ON "movimentacoes_estoque"("impressora_id", "criado_em");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_setor_id_criado_em_idx" ON "movimentacoes_estoque"("setor_id", "criado_em");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_pr_id_idx" ON "movimentacoes_estoque"("pr_id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_instalacao_id_idx" ON "movimentacoes_estoque"("instalacao_id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_usuario_id_idx" ON "movimentacoes_estoque"("usuario_id");

-- CreateIndex
CREATE INDEX "instalacoes_suprimento_impressora_id_instalada_em_idx" ON "instalacoes_suprimento"("impressora_id", "instalada_em");

-- CreateIndex
CREATE INDEX "instalacoes_suprimento_suprimento_id_instalada_em_idx" ON "instalacoes_suprimento"("suprimento_id", "instalada_em");

-- CreateIndex
CREATE INDEX "instalacoes_suprimento_setor_id_instalada_em_idx" ON "instalacoes_suprimento"("setor_id", "instalada_em");

-- CreateIndex
CREATE INDEX "instalacoes_suprimento_pr_id_idx" ON "instalacoes_suprimento"("pr_id");

-- CreateIndex
CREATE INDEX "instalacoes_suprimento_substituida_por_id_idx" ON "instalacoes_suprimento"("substituida_por_id");

-- CreateIndex
CREATE INDEX "suprimento_eventos_suprimento_id_criado_em_idx" ON "suprimento_eventos"("suprimento_id", "criado_em");

-- CreateIndex
CREATE INDEX "suprimento_eventos_usuario_id_idx" ON "suprimento_eventos"("usuario_id");

-- AddForeignKey
ALTER TABLE "estoque_suprimentos" ADD CONSTRAINT "estoque_suprimentos_suprimento_id_fkey" FOREIGN KEY ("suprimento_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_suprimento_id_fkey" FOREIGN KEY ("suprimento_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_setor_id_fkey" FOREIGN KEY ("setor_id") REFERENCES "setores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_pr_id_fkey" FOREIGN KEY ("pr_id") REFERENCES "prs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_instalacao_id_fkey" FOREIGN KEY ("instalacao_id") REFERENCES "instalacoes_suprimento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_estorna_id_fkey" FOREIGN KEY ("estorna_id") REFERENCES "movimentacoes_estoque"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_suprimento_id_fkey" FOREIGN KEY ("suprimento_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_setor_id_fkey" FOREIGN KEY ("setor_id") REFERENCES "setores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_retirada_por_id_fkey" FOREIGN KEY ("retirada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_anulada_por_id_fkey" FOREIGN KEY ("anulada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_pr_id_fkey" FOREIGN KEY ("pr_id") REFERENCES "prs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_substituida_por_id_fkey" FOREIGN KEY ("substituida_por_id") REFERENCES "instalacoes_suprimento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suprimento_eventos" ADD CONSTRAINT "suprimento_eventos_suprimento_id_fkey" FOREIGN KEY ("suprimento_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suprimento_eventos" ADD CONSTRAINT "suprimento_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =====================================================================
-- Ajustes manuais (o Prisma não expressa)
-- =====================================================================

UPDATE "modelos_toner" SET "nome" = "codigo" WHERE "nome" IS NULL;
ALTER TABLE "modelos_toner" ALTER COLUMN "nome" SET NOT NULL;

-- Todo suprimento tem uma linha de estoque; os existentes começam zerados.
INSERT INTO "estoque_suprimentos" ("suprimento_id", "atualizado_em")
SELECT "id", CURRENT_TIMESTAMP FROM "modelos_toner";

ALTER TABLE "modelos_toner" ADD CONSTRAINT "modelos_toner_nome_chk" CHECK (btrim("nome") <> '');
ALTER TABLE "modelos_toner" ADD CONSTRAINT "modelos_toner_cor_chk"
  CHECK ("tipo" NOT IN ('TONER', 'CARTUCHO_TINTA') OR "cor" IS NOT NULL);

ALTER TABLE "estoque_suprimentos" ADD CONSTRAINT "estoque_suprimentos_valores_chk"
  CHECK ("quantidade" >= 0 AND "quantidade_minima" >= 0 AND btrim("unidade") <> '');

ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_saldos_chk"
  CHECK ("quantidade" > 0 AND "saldo_anterior" >= 0 AND "saldo_posterior" >= 0
         AND abs("saldo_posterior" - "saldo_anterior") = "quantidade");
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_sentido_chk" CHECK (
  CASE
    WHEN "tipo" IN ('SALDO_INICIAL', 'ENTRADA_COMPRA', 'ENTRADA_REPOSICAO', 'DEVOLUCAO_ESTOQUE', 'AJUSTE_ENTRADA', 'ENTRADA_OUTRA')
      THEN "saldo_posterior" > "saldo_anterior"
    WHEN "tipo" = 'ESTORNO' THEN true
    ELSE "saldo_posterior" < "saldo_anterior"
  END);
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_campos_chk" CHECK (
  (("tipo" = 'DESCARTE') = ("motivo_descarte" IS NOT NULL))
  AND (("tipo" = 'ESTORNO') = ("estorna_id" IS NOT NULL))
  AND ("tipo" <> 'SAIDA_TRANSFERENCIA' OR btrim(coalesce("destino", '')) <> '')
  AND ("tipo" <> 'SAIDA_INSTALACAO' OR ("instalacao_id" IS NOT NULL AND "impressora_id" IS NOT NULL))
  AND ("impressora_id" IS NULL OR "setor_id" IS NOT NULL));
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_justificativa_chk" CHECK (
  "tipo" NOT IN ('AJUSTE_ENTRADA', 'AJUSTE_SAIDA', 'DEVOLUCAO_ESTOQUE', 'DEVOLUCAO_FORNECEDOR', 'DESCARTE',
                 'SAIDA_TRANSFERENCIA', 'ESTORNO', 'ENTRADA_OUTRA', 'SAIDA_OUTRA')
  OR btrim(coalesce("justificativa", '')) <> '');
CREATE UNIQUE INDEX "movimentacoes_estoque_saldo_inicial_unico" ON "movimentacoes_estoque" ("suprimento_id") WHERE "tipo" = 'SALDO_INICIAL';

ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_basico_chk"
  CHECK ("quantidade" > 0 AND "instalada_em" <= "criado_em");
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_retirada_chk" CHECK (
  (("retirada_em" IS NULL) = ("retirada_por_id" IS NULL))
  AND (("retirada_em" IS NULL) = ("motivo_retirada" IS NULL))
  AND (("retirada_em" IS NULL) = ("destino_retirada" IS NULL))
  AND ("retirada_em" IS NULL OR "retirada_em" >= "instalada_em")
  AND ("substituida_por_id" IS NULL OR ("retirada_em" IS NOT NULL AND "substituida_por_id" <> "id")));
ALTER TABLE "instalacoes_suprimento" ADD CONSTRAINT "instalacoes_suprimento_anulacao_chk" CHECK (
  (("anulada_em" IS NULL) = ("anulada_por_id" IS NULL))
  AND (("anulada_em" IS NULL) = ("motivo_anulacao" IS NULL))
  AND ("motivo_anulacao" IS NULL OR btrim("motivo_anulacao") <> ''));

CREATE FUNCTION "estoque_registro_permanente"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% não permite %: o registro é permanente', TG_TABLE_NAME, TG_OP;
END $$;
CREATE TRIGGER "movimentacoes_estoque_somente_insercao_trg" BEFORE UPDATE OR DELETE ON "movimentacoes_estoque"
  FOR EACH ROW EXECUTE FUNCTION "estoque_registro_permanente"();
CREATE TRIGGER "suprimento_eventos_somente_insercao_trg" BEFORE UPDATE OR DELETE ON "suprimento_eventos"
  FOR EACH ROW EXECUTE FUNCTION "estoque_registro_permanente"();
CREATE TRIGGER "estoque_suprimentos_sem_exclusao_trg" BEFORE DELETE ON "estoque_suprimentos"
  FOR EACH ROW EXECUTE FUNCTION "estoque_registro_permanente"();

-- A movimentação parte do saldo atual (linha travada até o fim da transação).
CREATE FUNCTION "movimentacao_parte_do_saldo"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE atual integer;
BEGIN
  SELECT "quantidade" INTO atual FROM "estoque_suprimentos" WHERE "suprimento_id" = NEW."suprimento_id" FOR UPDATE;
  IF atual IS NULL OR atual <> NEW."saldo_anterior" THEN
    RAISE EXCEPTION 'saldo anterior % diferente do estoque atual % (suprimento %)', NEW."saldo_anterior", atual, NEW."suprimento_id";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "movimentacoes_estoque_parte_do_saldo_trg" BEFORE INSERT ON "movimentacoes_estoque"
  FOR EACH ROW EXECUTE FUNCTION "movimentacao_parte_do_saldo"();

-- No fim da transação, o saldo é o da última movimentação. Impede editar o saldo por fora.
CREATE FUNCTION "estoque_confere_com_movimentacoes"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE saldo integer; ultimo integer;
BEGIN
  SELECT "quantidade" INTO saldo FROM "estoque_suprimentos" WHERE "suprimento_id" = NEW."suprimento_id";
  SELECT "saldo_posterior" INTO ultimo FROM "movimentacoes_estoque" WHERE "suprimento_id" = NEW."suprimento_id" ORDER BY "id" DESC LIMIT 1;
  IF saldo IS DISTINCT FROM coalesce(ultimo, 0) THEN
    RAISE EXCEPTION 'saldo % não confere com as movimentações (%) do suprimento %', saldo, coalesce(ultimo, 0), NEW."suprimento_id";
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER "estoque_suprimentos_confere_trg" AFTER INSERT OR UPDATE ON "estoque_suprimentos"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "estoque_confere_com_movimentacoes"();
CREATE CONSTRAINT TRIGGER "movimentacoes_estoque_confere_trg" AFTER INSERT ON "movimentacoes_estoque"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "estoque_confere_com_movimentacoes"();
