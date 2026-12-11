import { describe, expect, it } from "vitest";
import { poolConfig } from "./db-pool";

const url = "postgresql://u:p@localhost:5433/x";

describe("conexões com o banco", () => {
  it("na Vercel, cada instância abre no máximo 5 e solta as paradas", () => {
    expect(poolConfig(url, { VERCEL: "1" })).toEqual({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 15_000,
    });
  });

  it("no computador vale o padrão do driver", () => {
    expect(poolConfig(url, {})).toEqual({ connectionString: url });
  });
});
