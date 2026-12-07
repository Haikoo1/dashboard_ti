-- Base de Conhecimento: artigos, categorias, tipos, tags, versões, avaliações e vínculos.
-- Nenhuma tabela existente é alterada. Usa as extensões unaccent e pg_trgm (já vêm com o PostgreSQL).

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "status_artigo" AS ENUM ('RASCUNHO', 'EM_REVISAO', 'PUBLICADO', 'ARQUIVADO');

-- CreateEnum
CREATE TYPE "visibilidade_artigo" AS ENUM ('TODOS', 'EQUIPE_TI', 'SOMENTE_ADMIN');

-- CreateEnum
CREATE TYPE "origem_vinculo_artigo" AS ENUM ('MANUAL', 'SOLUCAO');

-- CreateTable
CREATE TABLE "base_categorias" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "descricao" VARCHAR(300),
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "base_categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_tipos" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(60) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "base_tipos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_tags" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(40) NOT NULL,
    "nome_exibicao" VARCHAR(40) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_artigos" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "resumo" VARCHAR(500) NOT NULL,
    "conteudo" TEXT NOT NULL,
    "palavras_chave" VARCHAR(300),
    "tipo_id" INTEGER NOT NULL,
    "categoria_id" INTEGER NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "status" "status_artigo" NOT NULL DEFAULT 'RASCUNHO',
    "visibilidade" "visibilidade_artigo" NOT NULL DEFAULT 'EQUIPE_TI',
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "versao_atual" INTEGER NOT NULL DEFAULT 1,
    "consultas" INTEGER NOT NULL DEFAULT 0,
    "publicado_em" TIMESTAMPTZ(3),
    "arquivado_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "base_artigos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_artigo_tags" (
    "artigo_id" INTEGER NOT NULL,
    "tag_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_tags_pkey" PRIMARY KEY ("artigo_id","tag_id")
);

-- CreateTable
CREATE TABLE "base_versoes" (
    "id" SERIAL NOT NULL,
    "artigo_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "resumo" VARCHAR(500) NOT NULL,
    "conteudo" TEXT NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "resumo_alteracao" VARCHAR(300),
    "restaurada_da_versao" INTEGER,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_versoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_avaliacoes" (
    "id" SERIAL NOT NULL,
    "artigo_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "util" BOOLEAN NOT NULL,
    "motivo" VARCHAR(200),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "base_avaliacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "base_artigo_prs" (
    "artigo_id" INTEGER NOT NULL,
    "pr_id" INTEGER NOT NULL,
    "origem" "origem_vinculo_artigo" NOT NULL DEFAULT 'MANUAL',
    "criado_por_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_prs_pkey" PRIMARY KEY ("artigo_id","pr_id")
);

-- CreateTable
CREATE TABLE "base_artigo_impressoras" (
    "artigo_id" INTEGER NOT NULL,
    "impressora_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_impressoras_pkey" PRIMARY KEY ("artigo_id","impressora_id")
);

-- CreateTable
CREATE TABLE "base_artigo_modelos_impressora" (
    "artigo_id" INTEGER NOT NULL,
    "modelo_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_modelos_impressora_pkey" PRIMARY KEY ("artigo_id","modelo_id")
);

-- CreateTable
CREATE TABLE "base_artigo_modelos_toner" (
    "artigo_id" INTEGER NOT NULL,
    "toner_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_modelos_toner_pkey" PRIMARY KEY ("artigo_id","toner_id")
);

-- CreateTable
CREATE TABLE "base_artigo_fabricantes" (
    "artigo_id" INTEGER NOT NULL,
    "fabricante_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "base_artigo_fabricantes_pkey" PRIMARY KEY ("artigo_id","fabricante_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "base_categorias_nome_key" ON "base_categorias"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "base_tipos_nome_key" ON "base_tipos"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "base_tags_nome_key" ON "base_tags"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "base_artigos_slug_key" ON "base_artigos"("slug");

-- CreateIndex
CREATE INDEX "base_artigos_status_categoria_id_idx" ON "base_artigos"("status", "categoria_id");

-- CreateIndex
CREATE INDEX "base_artigos_status_publicado_em_idx" ON "base_artigos"("status", "publicado_em");

-- CreateIndex
CREATE INDEX "base_artigos_tipo_id_idx" ON "base_artigos"("tipo_id");

-- CreateIndex
CREATE INDEX "base_artigos_autor_id_idx" ON "base_artigos"("autor_id");

-- CreateIndex
CREATE INDEX "base_artigos_atualizado_em_idx" ON "base_artigos"("atualizado_em");

-- CreateIndex
CREATE INDEX "base_artigo_tags_tag_id_idx" ON "base_artigo_tags"("tag_id");

-- CreateIndex
CREATE INDEX "base_versoes_autor_id_idx" ON "base_versoes"("autor_id");

-- CreateIndex
CREATE UNIQUE INDEX "base_versoes_artigo_id_numero_key" ON "base_versoes"("artigo_id", "numero");

-- CreateIndex
CREATE INDEX "base_avaliacoes_artigo_id_util_idx" ON "base_avaliacoes"("artigo_id", "util");

-- CreateIndex
CREATE UNIQUE INDEX "base_avaliacoes_artigo_id_usuario_id_key" ON "base_avaliacoes"("artigo_id", "usuario_id");

-- CreateIndex
CREATE INDEX "base_artigo_prs_pr_id_idx" ON "base_artigo_prs"("pr_id");

-- CreateIndex
CREATE INDEX "base_artigo_impressoras_impressora_id_idx" ON "base_artigo_impressoras"("impressora_id");

-- CreateIndex
CREATE INDEX "base_artigo_modelos_impressora_modelo_id_idx" ON "base_artigo_modelos_impressora"("modelo_id");

-- CreateIndex
CREATE INDEX "base_artigo_modelos_toner_toner_id_idx" ON "base_artigo_modelos_toner"("toner_id");

-- CreateIndex
CREATE INDEX "base_artigo_fabricantes_fabricante_id_idx" ON "base_artigo_fabricantes"("fabricante_id");

-- AddForeignKey
ALTER TABLE "base_artigos" ADD CONSTRAINT "base_artigos_tipo_id_fkey" FOREIGN KEY ("tipo_id") REFERENCES "base_tipos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigos" ADD CONSTRAINT "base_artigos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "base_categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigos" ADD CONSTRAINT "base_artigos_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_tags" ADD CONSTRAINT "base_artigo_tags_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_tags" ADD CONSTRAINT "base_artigo_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "base_tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_versoes" ADD CONSTRAINT "base_versoes_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_versoes" ADD CONSTRAINT "base_versoes_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_avaliacoes" ADD CONSTRAINT "base_avaliacoes_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_avaliacoes" ADD CONSTRAINT "base_avaliacoes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_prs" ADD CONSTRAINT "base_artigo_prs_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_prs" ADD CONSTRAINT "base_artigo_prs_pr_id_fkey" FOREIGN KEY ("pr_id") REFERENCES "prs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_prs" ADD CONSTRAINT "base_artigo_prs_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_impressoras" ADD CONSTRAINT "base_artigo_impressoras_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_impressoras" ADD CONSTRAINT "base_artigo_impressoras_impressora_id_fkey" FOREIGN KEY ("impressora_id") REFERENCES "impressoras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_modelos_impressora" ADD CONSTRAINT "base_artigo_modelos_impressora_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_modelos_impressora" ADD CONSTRAINT "base_artigo_modelos_impressora_modelo_id_fkey" FOREIGN KEY ("modelo_id") REFERENCES "modelos_impressora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_modelos_toner" ADD CONSTRAINT "base_artigo_modelos_toner_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_modelos_toner" ADD CONSTRAINT "base_artigo_modelos_toner_toner_id_fkey" FOREIGN KEY ("toner_id") REFERENCES "modelos_toner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_fabricantes" ADD CONSTRAINT "base_artigo_fabricantes_artigo_id_fkey" FOREIGN KEY ("artigo_id") REFERENCES "base_artigos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "base_artigo_fabricantes" ADD CONSTRAINT "base_artigo_fabricantes_fabricante_id_fkey" FOREIGN KEY ("fabricante_id") REFERENCES "fabricantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Regras que o Prisma não expressa
-- ---------------------------------------------------------------------------

ALTER TABLE "base_artigos"
  ADD CONSTRAINT "base_artigos_versao_atual_chk" CHECK ("versao_atual" >= 1),
  ADD CONSTRAINT "base_artigos_consultas_chk" CHECK ("consultas" >= 0),
  ADD CONSTRAINT "base_artigos_titulo_chk" CHECK (btrim("titulo") <> '' AND btrim("resumo") <> ''),
  ADD CONSTRAINT "base_artigos_publicacao_chk" CHECK ("status" <> 'PUBLICADO' OR "publicado_em" IS NOT NULL),
  ADD CONSTRAINT "base_artigos_arquivamento_chk" CHECK ("status" <> 'ARQUIVADO' OR "arquivado_em" IS NOT NULL);
ALTER TABLE "base_versoes" ADD CONSTRAINT "base_versoes_numero_chk" CHECK ("numero" >= 1);

-- Artigos e versões são permanentes: nada é apagado, versões também não são editadas.
CREATE FUNCTION "base_registro_permanente"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% não permite %: o registro é permanente', TG_TABLE_NAME, TG_OP;
END $$;
CREATE TRIGGER "base_versoes_somente_insercao_trg" BEFORE UPDATE OR DELETE ON "base_versoes"
  FOR EACH ROW EXECUTE FUNCTION "base_registro_permanente"();
CREATE TRIGGER "base_artigos_sem_exclusao_trg" BEFORE DELETE ON "base_artigos"
  FOR EACH ROW EXECUTE FUNCTION "base_registro_permanente"();

-- ---------------------------------------------------------------------------
-- Pesquisa: texto sem acento (unaccent fixado em uma função IMUTÁVEL para poder indexar)
-- ---------------------------------------------------------------------------

CREATE FUNCTION "base_normaliza"(texto text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
  $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$;

CREATE INDEX "base_artigos_busca_idx" ON "base_artigos" USING GIN ((
  setweight(to_tsvector('portuguese', "base_normaliza"("titulo")), 'A') ||
  setweight(to_tsvector('portuguese', "base_normaliza"(coalesce("palavras_chave", ''))), 'B') ||
  setweight(to_tsvector('portuguese', "base_normaliza"("resumo")), 'C') ||
  setweight(to_tsvector('portuguese', "base_normaliza"("conteudo")), 'D')
));
CREATE INDEX "base_artigos_titulo_trgm_idx" ON "base_artigos" USING GIN ("base_normaliza"("titulo") gin_trgm_ops);
CREATE INDEX "base_tags_nome_trgm_idx" ON "base_tags" USING GIN ("nome" gin_trgm_ops);
