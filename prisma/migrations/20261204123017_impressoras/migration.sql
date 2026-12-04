-- CreateEnum
CREATE TYPE "status_impressora" AS ENUM ('ATIVA', 'INATIVA', 'MANUTENCAO', 'INDISPONIVEL');

-- CreateEnum
CREATE TYPE "tipo_impressora" AS ENUM ('IMPRESSORA', 'MULTIFUNCIONAL', 'ETIQUETAS', 'PLOTTER', 'OUTRO');

-- CreateEnum
CREATE TYPE "tecnologia_impressao" AS ENUM ('LASER', 'LED', 'JATO_DE_TINTA', 'TERMICA', 'MATRICIAL', 'OUTRA');

-- CreateEnum
CREATE TYPE "conexao_impressora" AS ENUM ('REDE', 'USB', 'OUTRA');

-- CreateEnum
CREATE TYPE "tipo_evento_impressora" AS ENUM ('CADASTRO', 'DADOS_ALTERADOS', 'MOVIMENTACAO', 'REDE_ALTERADA', 'STATUS_ALTERADO', 'MANUTENCAO_ABERTA', 'MANUTENCAO_ATUALIZADA', 'MANUTENCAO_CONCLUIDA', 'MANUTENCAO_CANCELADA');

-- CreateEnum
CREATE TYPE "tipo_manutencao" AS ENUM ('PREVENTIVA', 'CORRETIVA', 'LIMPEZA', 'TROCA_DE_PECAS', 'CONFIGURACAO', 'CONEXAO', 'IMPRESSAO', 'OUTRO');

-- CreateEnum
CREATE TYPE "status_manutencao" AS ENUM ('ABERTA', 'EM_ANDAMENTO', 'CONCLUIDA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "cor_toner" AS ENUM ('PRETO', 'CIANO', 'MAGENTA', 'AMARELO', 'TRICOLOR', 'OUTRA');

-- AlterTable
ALTER TABLE "prs" ADD COLUMN     "impressora_id" INTEGER;

-- CreateTable
CREATE TABLE "fabricantes" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fabricantes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelos_impressora" (
    "id" SERIAL NOT NULL,
    "fabricante_id" INTEGER NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "tipo" "tipo_impressora",
    "tecnologia" "tecnologia_impressao",
    "colorida" BOOLEAN,
    "caracteristicas" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "modelos_impressora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "impressoras" (
    "id" SERIAL NOT NULL,
    "identificacao" VARCHAR(100) NOT NULL,
    "modelo_id" INTEGER NOT NULL,
    "numero_serie" VARCHAR(100),
    "patrimonio" VARCHAR(50),
    "setor_id" INTEGER NOT NULL,
    "localizacao" VARCHAR(150),
    "sala" VARCHAR(100),
    "responsavel_id" INTEGER,
    "endereco_ip" VARCHAR(45),
    "hostname" VARCHAR(253),
    "endereco_mac" VARCHAR(17),
    "conexao" "conexao_impressora",
    "protocolo_porta" VARCHAR(100),
    "informacoes_tecnicas" TEXT,
    "observacoes" TEXT,
    "status" "status_impressora" NOT NULL DEFAULT 'ATIVA',
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "impressoras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "impressora_eventos" (
    "id" SERIAL NOT NULL,
    "impressora_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "tipo_evento_impressora" NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status_anterior" "status_impressora",
    "status_novo" "status_impressora",
    "alteracoes" JSONB,
    "motivo" TEXT,
    "manutencao_id" INTEGER,

    CONSTRAINT "impressora_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manutencoes" (
    "id" SERIAL NOT NULL,
    "impressora_id" INTEGER NOT NULL,
    "tipo" "tipo_manutencao" NOT NULL,
    "status" "status_manutencao" NOT NULL DEFAULT 'ABERTA',
    "problema" TEXT NOT NULL,
    "diagnostico" TEXT,
    "solucao" TEXT,
    "tecnico_id" INTEGER NOT NULL,
    "aberta_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "encerrada_em" TIMESTAMPTZ(3),
    "observacoes" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "manutencoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelos_toner" (
    "id" SERIAL NOT NULL,
    "fabricante_id" INTEGER NOT NULL,
    "codigo" VARCHAR(60) NOT NULL,
    "descricao" VARCHAR(200),
    "cor" "cor_toner" NOT NULL,
    "rendimento_paginas" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "modelos_toner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compatibilidade_toner" (
    "id" SERIAL NOT NULL,
    "modelo_impressora_id" INTEGER NOT NULL,
    "modelo_toner_id" INTEGER NOT NULL,
    "observacao" VARCHAR(300),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "compatibilidade_toner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "modelos_impressora_fabricante_id_idx" ON "modelos_impressora"("fabricante_id");

-- CreateIndex
CREATE UNIQUE INDEX "impressoras_numero_serie_key" ON "impressoras"("numero_serie");

-- CreateIndex
CREATE UNIQUE INDEX "impressoras_patrimonio_key" ON "impressoras"("patrimonio");

-- CreateIndex
CREATE INDEX "impressoras_modelo_id_idx" ON "impressoras"("modelo_id");

-- CreateIndex
CREATE INDEX "impressoras_setor_id_idx" ON "impressoras"("setor_id");

-- CreateIndex
CREATE INDEX "impressoras_status_idx" ON "impressoras"("status");

-- CreateIndex
CREATE INDEX "impressoras_responsavel_id_idx" ON "impressoras"("responsavel_id");

-- CreateIndex
CREATE INDEX "impressora_eventos_impressora_id_criado_em_idx" ON "impressora_eventos"("impressora_id", "criado_em");

-- CreateIndex
CREATE INDEX "impressora_eventos_tipo_criado_em_idx" ON "impressora_eventos"("tipo", "criado_em");

-- CreateIndex
CREATE INDEX "impressora_eventos_usuario_id_idx" ON "impressora_eventos"("usuario_id");

-- CreateIndex
CREATE INDEX "impressora_eventos_manutencao_id_idx" ON "impressora_eventos"("manutencao_id");

-- CreateIndex
CREATE INDEX "manutencoes_impressora_id_aberta_em_idx" ON "manutencoes"("impressora_id", "aberta_em");

-- CreateIndex
CREATE INDEX "manutencoes_status_idx" ON "manutencoes"("status");

-- CreateIndex
CREATE INDEX "manutencoes_tecnico_id_idx" ON "manutencoes"("tecnico_id");

-- CreateIndex
CREATE INDEX "modelos_toner_fabricante_id_idx" ON "modelos_toner"("fabricante_id");

-- CreateIndex
CREATE INDEX "compatibilidade_toner_modelo_toner_id_idx" ON "compatibilidade_toner"("modelo_toner_id");

-- CreateIndex
CREATE UNIQUE INDEX "compatibilidade_toner_modelo_impressora_id_modelo_toner_id_key" ON "compatibilidade_toner"("modelo_impressora_id", "modelo_toner_id");

-- CreateIndex
CREATE INDEX "prs_impressora_id_idx" ON "prs"("impressora_id");

-- AddForeignKey
ALTER TABLE "prs" ADD CONSTRAINT "prs_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelos_impressora" ADD CONSTRAINT "modelos_impressora_fabricante_id_fkey" FOREIGN KEY ("fabricante_id") REFERENCES "fabricantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_modelo_id_fkey" FOREIGN KEY ("modelo_id") REFERENCES "modelos_impressora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_setor_id_fkey" FOREIGN KEY ("setor_id") REFERENCES "setores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressora_eventos" ADD CONSTRAINT "impressora_eventos_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressora_eventos" ADD CONSTRAINT "impressora_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impressora_eventos" ADD CONSTRAINT "impressora_eventos_manutencao_id_fkey" FOREIGN KEY ("manutencao_id") REFERENCES "manutencoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_tecnico_id_fkey" FOREIGN KEY ("tecnico_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelos_toner" ADD CONSTRAINT "modelos_toner_fabricante_id_fkey" FOREIGN KEY ("fabricante_id") REFERENCES "fabricantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compatibilidade_toner" ADD CONSTRAINT "compatibilidade_toner_modelo_impressora_id_fkey" FOREIGN KEY ("modelo_impressora_id") REFERENCES "modelos_impressora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compatibilidade_toner" ADD CONSTRAINT "compatibilidade_toner_modelo_toner_id_fkey" FOREIGN KEY ("modelo_toner_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Regras de integridade adicionais, escritas à mão.
-- ---------------------------------------------------------------------------

-- Unicidade sem diferenciar maiúsculas.
CREATE UNIQUE INDEX "fabricantes_nome_ci_key" ON "fabricantes" (lower("nome"));
CREATE UNIQUE INDEX "modelos_impressora_nome_ci_key" ON "modelos_impressora" ("fabricante_id", lower("nome"));
CREATE UNIQUE INDEX "impressoras_identificacao_ci_key" ON "impressoras" (lower("identificacao"));
CREATE UNIQUE INDEX "modelos_toner_codigo_ci_key" ON "modelos_toner" ("fabricante_id", upper("codigo"));

-- Série e patrimônio gravados normalizados (a unicidade depende disso).
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_numero_serie_chk"
  CHECK ("numero_serie" IS NULL OR ("numero_serie" <> '' AND "numero_serie" = upper(btrim("numero_serie"))));
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_patrimonio_chk"
  CHECK ("patrimonio" IS NULL OR ("patrimonio" <> '' AND "patrimonio" = upper(btrim("patrimonio"))));
ALTER TABLE "impressoras" ADD CONSTRAINT "impressoras_endereco_mac_chk"
  CHECK ("endereco_mac" IS NULL OR "endereco_mac" ~ '^([0-9A-F]{2}:){5}[0-9A-F]{2}$');

ALTER TABLE "modelos_toner" ADD CONSTRAINT "modelos_toner_rendimento_chk"
  CHECK ("rendimento_paginas" IS NULL OR "rendimento_paginas" > 0);

-- Manutenção: encerrada tem data; concluída tem solução; datas coerentes.
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_encerramento_chk"
  CHECK (("status" IN ('CONCLUIDA', 'CANCELADA')) = ("encerrada_em" IS NOT NULL));
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_solucao_chk"
  CHECK ("status" <> 'CONCLUIDA' OR btrim(coalesce("solucao", '')) <> '');
ALTER TABLE "manutencoes" ADD CONSTRAINT "manutencoes_datas_chk"
  CHECK ("encerrada_em" IS NULL OR "encerrada_em" >= "aberta_em");

-- Cada tipo de evento exige os próprios campos.
ALTER TABLE "impressora_eventos" ADD CONSTRAINT "impressora_eventos_campos_por_tipo_chk" CHECK (
  CASE
    WHEN "tipo" = 'CADASTRO' THEN "status_novo" IS NOT NULL
    WHEN "tipo" = 'STATUS_ALTERADO' THEN "status_anterior" IS NOT NULL AND "status_novo" IS NOT NULL
                                     AND "status_anterior" <> "status_novo"
    WHEN "tipo" IN ('DADOS_ALTERADOS', 'MOVIMENTACAO', 'REDE_ALTERADA') THEN "alteracoes" IS NOT NULL
    ELSE "manutencao_id" IS NOT NULL
  END
);
-- Sair de "ativa", inativar e reativar exigem motivo.
ALTER TABLE "impressora_eventos" ADD CONSTRAINT "impressora_eventos_motivo_chk" CHECK (
  "tipo" <> 'STATUS_ALTERADO'
  OR NOT ("status_anterior" IN ('ATIVA', 'INATIVA') OR "status_novo" = 'INATIVA')
  OR btrim(coalesce("motivo", '')) <> ''
);

-- Histórico só aceita inserção. Correção é sempre um novo evento.
CREATE FUNCTION "impressora_eventos_somente_insercao"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O histórico de impressoras não pode ser alterado nem excluído.';
END;
$$;
CREATE TRIGGER "impressora_eventos_somente_insercao_trg"
  BEFORE UPDATE OR DELETE ON "impressora_eventos"
  FOR EACH ROW EXECUTE FUNCTION "impressora_eventos_somente_insercao"();
