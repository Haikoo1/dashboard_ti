-- O solicitante do PR passa a ser um nome digitado. Só acrescenta: a ligação com o usuário
-- antigo continua gravada nos PRs que já existem, e nada é apagado.
ALTER TABLE "prs" ADD COLUMN "solicitante_nome" VARCHAR(150);

UPDATE "prs" AS p SET "solicitante_nome" = u."nome" FROM "usuarios" AS u WHERE u."id" = p."solicitante_id";

ALTER TABLE "prs" ALTER COLUMN "solicitante_id" DROP NOT NULL;
