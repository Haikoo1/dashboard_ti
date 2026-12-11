// Configuração do Prisma (ferramenta de acesso ao banco de dados).
// O Prisma 7 não lê o arquivo .env sozinho; o "dotenv" faz isso.
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

const url = env("DATABASE_URL");

// No banco online (Neon), o endereço com "-pooler" serve para o sistema no ar, mas as migrations
// precisam do endereço direto.
if (process.argv.includes("migrate") && url.includes("-pooler.")) {
  throw new Error('DATABASE_URL aponta para o pooler. Para migrations, use o endereço direto do banco (sem "-pooler").');
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url,
  },
});
