// O banco online pode demorar para acordar (ou ficar com todas as conexões ocupadas): uma gravação
// precisa esperar mais que os 2 segundos que o Prisma dá por padrão.
import { afterAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Recusado: TEST_DATABASE_URL precisa apontar para um banco _test.");
  process.env.DATABASE_URL = url;
  process.env.APP_DATA_MODE = "real";
});

import { db } from "@/lib/db";

afterAll(() => db.$disconnect());

describe("gravação com o banco ocupado", () => {
  it("espera uma conexão ficar livre em vez de desistir em 2 segundos", async () => {
    // Ocupa as 10 conexões do computador por 3 segundos.
    const busy = Array.from({ length: 10 }, () => db.$executeRaw`SELECT pg_sleep(3)`);
    const running = Promise.all(busy);
    await new Promise((resolve) => setTimeout(resolve, 300));

    await expect(db.$transaction((tx) => tx.$queryRaw`SELECT 1 AS ok`)).resolves.toEqual([{ ok: 1 }]);
    await running;
  });
});
