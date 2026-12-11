// Conexão única com o banco de dados, compartilhada por toda a aplicação.
//
// Modo de dados (APP_DATA_MODE no .env):
//   "real" (padrão) -> DATABASE_URL       (banco gestao_ti)
//   "demo"          -> DEMO_DATABASE_URL  (banco gestao_ti_demo, dados fictícios)
//
// Em desenvolvimento, o Next.js recarrega os módulos a cada alteração; guardar a
// instância em globalThis evita abrir uma nova conexão a cada recarga.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getDataMode, type DataMode } from "@/lib/data-mode";
import { poolConfig } from "@/lib/db-pool";

export { getDataMode, type DataMode };

function getConnectionString(mode: DataMode): string {
  const variable = mode === "demo" ? "DEMO_DATABASE_URL" : "DATABASE_URL";
  const url = process.env[variable];
  if (!url) throw new Error(`${variable} não definida. Copie .env.example para .env.`);
  return url;
}

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg(poolConfig(connectionString)),
    // O banco online pode demorar para acordar: mais folga que o padrão (2 s para começar, 5 s para terminar).
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    // Cofre de acessos: a senha cifrada NUNCA vem por padrão (nem em include, nem em findMany sem
    // select, nem pela relação). Só quem pede `select: { encrypted: true }` a recebe: o service que revela.
    omit: { accessSecret: { encrypted: true } },
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? createPrismaClient(getConnectionString(getDataMode()));

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
