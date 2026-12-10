// Os testes não usam o login do .env: cada teste de login define o seu.
// Vazio (e não apagado) para o "dotenv/config" não preencher de volta.
process.env.LOGIN_USUARIO = "";
process.env.LOGIN_SENHA_HASH = "";
process.env.SESSAO_SEGREDO = "";
