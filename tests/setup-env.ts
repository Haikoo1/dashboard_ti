// Os testes não usam o login do .env: cada teste de login define o seu.
import { vi } from "vitest";

// connection() só funciona dentro de uma requisição do Next; nos testes ele não faz nada.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

// Vazio (e não apagado) para o "dotenv/config" não preencher de volta.
process.env.LOGIN_USUARIO = "";
process.env.LOGIN_SENHA_HASH = "";
process.env.SESSAO_SEGREDO = "";
