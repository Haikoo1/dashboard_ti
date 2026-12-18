-- Excluir impressoras e catálogo sem apagar histórico. Só acrescenta colunas vazias.
ALTER TABLE "fabricantes" ADD COLUMN "excluido_em" TIMESTAMP(3);
ALTER TABLE "modelos_impressora" ADD COLUMN "excluido_em" TIMESTAMP(3);
ALTER TABLE "impressoras" ADD COLUMN "excluido_em" TIMESTAMP(3);
ALTER TABLE "modelos_toner" ADD COLUMN "excluido_em" TIMESTAMP(3);
