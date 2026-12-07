-- Sugestões de atualização de artigos publicados (Base de Conhecimento, 08.5).

-- CreateEnum
CREATE TYPE "status_sugestao_artigo" AS ENUM ('PENDENTE', 'APLICADA', 'RECUSADA');

-- CreateTable
CREATE TABLE "base_sugestoes" (
    "id" SERIAL NOT NULL,
    "artigo_id" INTEGER NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "versao_base" INTEGER NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "resumo" VARCHAR(500) NOT NULL,
    "conteudo" TEXT NOT NULL,
    "motivo" VARCHAR(300) NOT NULL,
    "status" "status_sugestao_artigo" NOT NULL DEFAULT 'PENDENTE',
    "decidida_por_id" INTEGER,
    "decidida_em" TIMESTAMPTZ(3),
    "nota_decisao" VARCHAR(300),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_sugestoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "base_sugestoes_status_criado_em_idx" ON "base_sugestoes"("status", "criado_em");

-- CreateIndex
CREATE INDEX "base_sugestoes_artigo_id_status_idx" ON "base_sugestoes"("artigo_id", "status");

-- CreateIndex
CREATE INDEX "base_sugestoes_autor_id_idx" ON "base_sugestoes"("autor_id");

-- CreateIndex
CREATE INDEX "base_sugestoes_decidida_por_id_idx" ON "base_sugestoes"("decidida_por_id");

-- AddForeignKey
ALTER TABLE "base_sugestoes" ADD CONSTRAINT "base_sugestoes_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_sugestoes" ADD CONSTRAINT "base_sugestoes_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_sugestoes" ADD CONSTRAINT "base_sugestoes_decidida_por_id_fkey" FOREIGN KEY ("decidida_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Regras de integridade que o Prisma não expressa.
ALTER TABLE "base_sugestoes"
  ADD CONSTRAINT "base_sugestoes_versao_chk" CHECK ("versao_base" >= 1),
  ADD CONSTRAINT "base_sugestoes_texto_chk" CHECK (btrim("titulo") <> '' AND btrim("resumo") <> '' AND btrim("motivo") <> ''),
  -- Pendente não tem decisão; aplicada ou recusada tem quem decidiu e quando; recusa exige o motivo.
  ADD CONSTRAINT "base_sugestoes_decisao_chk" CHECK (
    ("status" = 'PENDENTE' AND "decidida_por_id" IS NULL AND "decidida_em" IS NULL)
    OR ("status" <> 'PENDENTE' AND "decidida_por_id" IS NOT NULL AND "decidida_em" IS NOT NULL)
  ),
  ADD CONSTRAINT "base_sugestoes_recusa_chk" CHECK ("status" <> 'RECUSADA' OR btrim(coalesce("nota_decisao", '')) <> '');

-- Sugestões nunca são apagadas; o que foi decidido não muda mais.
CREATE FUNCTION "base_sugestao_permanente"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Sugestões da Base de Conhecimento não podem ser apagadas.';
  END IF;
  IF OLD."status" <> 'PENDENTE' THEN
    RAISE EXCEPTION 'Sugestão já decidida não pode ser alterada.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "base_sugestoes_permanente_trg" BEFORE UPDATE OR DELETE ON "base_sugestoes"
  FOR EACH ROW EXECUTE FUNCTION "base_sugestao_permanente"();
