-- Gestão de Acessos (cofre de credenciais): categorias, acessos, senhas cifradas e auditoria.
-- Nenhuma tabela existente é alterada. A senha fica SEPARADA do cadastro (acesso_segredos) e a aplicação só
-- grava o valor CIFRADO (AES-256-GCM): o banco recusa tudo o que não tiver o formato do cifrado. Ele garante
-- o formato, não a cifragem em si.
--
-- Limite conhecido: os gatilhos protegem contra a aplicação, não contra quem é dono do banco
-- (TRUNCATE, DISABLE TRIGGER e DROP continuam possíveis para o dono). A separação de papéis do banco
-- fica para a Etapa 12. As datas de criação são preenchidas pela aplicação.
-- Atenção: uma violação de CHECK faz o PostgreSQL mostrar a linha recusada na mensagem de erro e no LOG
-- DO SERVIDOR (que a aplicação não controla). Por isso o service do cofre (T3) valida o formato antes de
-- gravar (o CHECK é só a última barreira: se disparar, é bug) e nunca deixa esse erro sair nem o registra.

-- CreateEnum
CREATE TYPE "status_acesso" AS ENUM ('ATIVO', 'ARQUIVADO');

-- CreateEnum
CREATE TYPE "visibilidade_acesso" AS ENUM ('EQUIPE_TI', 'SOMENTE_ADMIN');

-- CreateEnum
CREATE TYPE "tipo_evento_acesso" AS ENUM ('CRIADO', 'EDITADO', 'SENHA_DEFINIDA', 'SENHA_ALTERADA', 'SENHA_APAGADA', 'CONSULTADO', 'SENHA_REVELADA', 'SENHA_COPIADA', 'ARQUIVADO', 'REATIVADO', 'ACESSO_NEGADO');

-- CreateTable
CREATE TABLE "acesso_categorias" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "descricao" VARCHAR(300),
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "acesso_categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acessos" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(150) NOT NULL,
    "url" VARCHAR(500),
    "usuario" VARCHAR(200),
    "descricao" VARCHAR(500),
    "observacoes" VARCHAR(2000),
    "categoria_id" INTEGER NOT NULL,
    "visibilidade" "visibilidade_acesso" NOT NULL DEFAULT 'EQUIPE_TI',
    "status" "status_acesso" NOT NULL DEFAULT 'ATIVO',
    "criado_por_id" INTEGER NOT NULL,
    "atualizado_por_id" INTEGER NOT NULL,
    "arquivado_por_id" INTEGER,
    "arquivado_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "acessos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acesso_segredos" (
    "acesso_id" INTEGER NOT NULL,
    "senha_cifrada" TEXT NOT NULL,
    "atualizada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizada_por_id" INTEGER NOT NULL,

    CONSTRAINT "acesso_segredos_pkey" PRIMARY KEY ("acesso_id")
);

-- CreateTable
CREATE TABLE "acesso_eventos" (
    "id" SERIAL NOT NULL,
    "acesso_id" INTEGER,
    "usuario_id" INTEGER,
    "tipo" "tipo_evento_acesso" NOT NULL,
    "alteracoes" JSONB,
    "motivo" VARCHAR(300),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acesso_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acesso_categorias_nome_key" ON "acesso_categorias"("nome");

-- CreateIndex
CREATE INDEX "acessos_status_visibilidade_categoria_id_idx" ON "acessos"("status", "visibilidade", "categoria_id");

-- CreateIndex
CREATE INDEX "acessos_categoria_id_idx" ON "acessos"("categoria_id");

-- CreateIndex
CREATE INDEX "acessos_criado_por_id_idx" ON "acessos"("criado_por_id");

-- CreateIndex
CREATE INDEX "acessos_atualizado_por_id_idx" ON "acessos"("atualizado_por_id");

-- CreateIndex
CREATE INDEX "acessos_arquivado_por_id_idx" ON "acessos"("arquivado_por_id");

-- CreateIndex
CREATE INDEX "acesso_segredos_atualizada_por_id_idx" ON "acesso_segredos"("atualizada_por_id");

-- CreateIndex
CREATE INDEX "acesso_eventos_acesso_id_criado_em_idx" ON "acesso_eventos"("acesso_id", "criado_em");

-- CreateIndex
CREATE INDEX "acesso_eventos_tipo_criado_em_idx" ON "acesso_eventos"("tipo", "criado_em");

-- CreateIndex
CREATE INDEX "acesso_eventos_usuario_id_criado_em_idx" ON "acesso_eventos"("usuario_id", "criado_em");

-- AddForeignKey
ALTER TABLE "acessos" ADD CONSTRAINT "acessos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "acesso_categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos" ADD CONSTRAINT "acessos_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos" ADD CONSTRAINT "acessos_atualizado_por_id_fkey" FOREIGN KEY ("atualizado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos" ADD CONSTRAINT "acessos_arquivado_por_id_fkey" FOREIGN KEY ("arquivado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acesso_segredos" ADD CONSTRAINT "acesso_segredos_acesso_id_fkey" FOREIGN KEY ("acesso_id") REFERENCES "acessos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acesso_segredos" ADD CONSTRAINT "acesso_segredos_atualizada_por_id_fkey" FOREIGN KEY ("atualizada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acesso_eventos" ADD CONSTRAINT "acesso_eventos_acesso_id_fkey" FOREIGN KEY ("acesso_id") REFERENCES "acessos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acesso_eventos" ADD CONSTRAINT "acesso_eventos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Regras de integridade que o Prisma não expressa.
ALTER TABLE "acesso_categorias" ADD CONSTRAINT "acesso_categorias_nome_chk" CHECK (btrim("nome") <> '');
-- "Servidores" e "servidores " são o mesmo nome.
CREATE UNIQUE INDEX "acesso_categorias_nome_normalizado_key" ON "acesso_categorias" (lower(btrim("nome")));

ALTER TABLE "acessos"
  ADD CONSTRAINT "acessos_nome_chk" CHECK (btrim("nome") <> ''),
  ADD CONSTRAINT "acessos_texto_chk" CHECK (("url" IS NULL OR btrim("url") <> '') AND ("usuario" IS NULL OR btrim("usuario") <> '')),
  ADD CONSTRAINT "acessos_arquivamento_chk" CHECK (
    ("status" = 'ARQUIVADO' AND "arquivado_em" IS NOT NULL AND "arquivado_por_id" IS NOT NULL)
    OR ("status" = 'ATIVO' AND "arquivado_em" IS NULL AND "arquivado_por_id" IS NULL)
  );

-- Formato do cifrado: v1:idChave(8 hex):iv(16):tag(22, último caractere canônico):cifrado (base64url).
-- Texto puro não passa. Pior caso: 52 + 5462 caracteres, abaixo do limite de 6000.
ALTER TABLE "acesso_segredos"
  ADD CONSTRAINT "acesso_segredos_formato_chk" CHECK (
    "senha_cifrada" ~ '^v1:[0-9a-f]{8}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{21}[AQgw]:[A-Za-z0-9_-]+$'
    AND length("senha_cifrada") <= 6000
  );

ALTER TABLE "acesso_eventos"
  -- "alteracoes" é uma lista fechada de NOMES de campos (1 a 12), nunca valores.
  ADD CONSTRAINT "acesso_eventos_alteracoes_chk" CHECK (
    "alteracoes" IS NULL
    OR CASE WHEN jsonb_typeof("alteracoes") = 'array'
         THEN jsonb_array_length("alteracoes") BETWEEN 1 AND 12
              AND "alteracoes" <@ '["nome","url","usuario","descricao","observacoes","categoria","visibilidade"]'::jsonb
         ELSE false END
  ),
  -- Só CRIADO e EDITADO têm lista de campos (EDITADO sempre tem); trocar a senha é SENHA_ALTERADA, nunca EDITADO.
  ADD CONSTRAINT "acesso_eventos_tipo_alteracoes_chk" CHECK (
    ("tipo" <> 'EDITADO' OR "alteracoes" IS NOT NULL)
    AND ("tipo" IN ('CRIADO', 'EDITADO') OR "alteracoes" IS NULL)
  ),
  -- Na tentativa negada o motivo é só um CÓDIGO fechado, nunca texto da requisição (alguém pode digitar a
  -- senha no campo errado, e a auditoria é permanente).
  ADD CONSTRAINT "acesso_eventos_negado_motivo_chk" CHECK (
    "tipo" <> 'ACESSO_NEGADO'
    OR "motivo" IS NULL
    OR "motivo" IN ('SEM_PERMISSAO', 'ACESSO_INEXISTENTE', 'USUARIO_INVALIDO', 'COFRE_FECHADO', 'LIMITE_EXCEDIDO', 'DADOS_INVALIDOS')
  ),
  -- Só a tentativa negada pode ficar sem acesso identificável ou sem usuário válido.
  ADD CONSTRAINT "acesso_eventos_negado_chk" CHECK (
    ("acesso_id" IS NOT NULL AND "usuario_id" IS NOT NULL) OR "tipo" = 'ACESSO_NEGADO'
  ),
  -- Motivo não vazio e sem nada com cara de cifrado.
  ADD CONSTRAINT "acesso_eventos_motivo_chk" CHECK ("motivo" IS NULL OR (btrim("motivo") <> '' AND "motivo" !~ 'v1:[0-9a-f]{8}:'));

-- Acessos e auditoria são permanentes: nada é apagado; eventos também não são editados.
CREATE FUNCTION "acesso_registro_permanente"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% não permite %: o registro é permanente', TG_TABLE_NAME, TG_OP;
END $$;
CREATE TRIGGER "acesso_eventos_somente_insercao_trg" BEFORE UPDATE OR DELETE ON "acesso_eventos"
  FOR EACH ROW EXECUTE FUNCTION "acesso_registro_permanente"();
CREATE TRIGGER "acessos_sem_exclusao_trg" BEFORE DELETE ON "acessos"
  FOR EACH ROW EXECUTE FUNCTION "acesso_registro_permanente"();

-- Identidade e coerência do acesso: o id e o autor/data de criação não mudam (o cifrado depende do id);
-- acesso arquivado não é editado (reative antes).
CREATE FUNCTION "acesso_coerencia"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id" THEN
    RAISE EXCEPTION 'O identificador do acesso não pode ser alterado.';
  END IF;
  IF NEW."criado_por_id" IS DISTINCT FROM OLD."criado_por_id" OR NEW."criado_em" IS DISTINCT FROM OLD."criado_em" THEN
    RAISE EXCEPTION 'Autor e data de criação do acesso não podem ser alterados.';
  END IF;
  IF OLD."status" = 'ARQUIVADO' AND NEW."status" = 'ARQUIVADO'
     AND ROW(NEW."nome", NEW."url", NEW."usuario", NEW."descricao", NEW."observacoes", NEW."categoria_id", NEW."visibilidade", NEW."arquivado_por_id", NEW."arquivado_em", NEW."atualizado_por_id")
         IS DISTINCT FROM
         ROW(OLD."nome", OLD."url", OLD."usuario", OLD."descricao", OLD."observacoes", OLD."categoria_id", OLD."visibilidade", OLD."arquivado_por_id", OLD."arquivado_em", OLD."atualizado_por_id") THEN
    RAISE EXCEPTION 'Acesso arquivado não pode ser editado: reative-o antes.';
  END IF;
  -- Arquivar e reativar só mexem em status e arquivamento; o resto é uma edição à parte.
  IF OLD."status" <> NEW."status"
     AND ROW(NEW."nome", NEW."url", NEW."usuario", NEW."descricao", NEW."observacoes", NEW."categoria_id", NEW."visibilidade")
         IS DISTINCT FROM
         ROW(OLD."nome", OLD."url", OLD."usuario", OLD."descricao", OLD."observacoes", OLD."categoria_id", OLD."visibilidade") THEN
    RAISE EXCEPTION 'Arquivar ou reativar não pode vir junto com outras alterações.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "acessos_coerencia_trg" BEFORE UPDATE ON "acessos"
  FOR EACH ROW EXECUTE FUNCTION "acesso_coerencia"();

-- Senha: só acesso ativo recebe ou troca senha (apagar vale sempre). A data é do banco, não de quem grava.
-- FOR SHARE trava a linha do acesso: uma troca de senha concorrente com o arquivamento espera e relê o status.
CREATE FUNCTION "acesso_segredo_coerencia"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  parent_status "status_acesso";
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."acesso_id" IS DISTINCT FROM OLD."acesso_id" THEN
    RAISE EXCEPTION 'A senha não pode ser movida para outro acesso.';
  END IF;
  SELECT "status" INTO parent_status FROM "acessos" WHERE "id" = NEW."acesso_id" FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acesso da senha não encontrado.';
  END IF;
  IF parent_status <> 'ATIVO' THEN
    RAISE EXCEPTION 'Só acesso ativo recebe ou troca senha.';
  END IF;
  NEW."atualizada_em" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "acesso_segredos_coerencia_trg" BEFORE INSERT OR UPDATE ON "acesso_segredos"
  FOR EACH ROW EXECUTE FUNCTION "acesso_segredo_coerencia"();
