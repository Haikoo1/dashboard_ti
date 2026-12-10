// npm run login:senha
// Pergunta o usuário e a senha e mostra as três linhas para colar no .env (ou nas variáveis da
// hospedagem). A senha não aparece na tela nem é gravada: só o resumo dela.
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "../src/modules/auth/domain/login";

const MIN_PASSWORD_LENGTH = 12;

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});

async function main() {
  if (!process.stdin.isTTY) throw new Error("Rode este comando num terminal, digitando os dados.");
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  const ask = (question: string, secret = false) =>
    new Promise<string>((resolve) => {
      terminal.question(question, (answer) => {
        if (secret) process.stdout.write("\n");
        hidden = false;
        resolve(answer);
      });
      hidden = secret;
    });

  try {
    const user = (await ask("Usuário: ")).trim();
    if (!/^[A-Za-z0-9._@-]{3,60}$/.test(user)) throw new Error("Use de 3 a 60 letras, números, ponto, hífen, _ ou @.");
    const password = await ask(`Senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres): `, true);
    if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) throw new Error(`A senha precisa ter de ${MIN_PASSWORD_LENGTH} a 200 caracteres.`);
    if ((await ask("Repita a senha: ", true)) !== password) throw new Error("As duas senhas são diferentes.");

    console.log("\nCole estas três linhas no arquivo .env (na Vercel: Settings > Environment Variables):\n");
    console.log(`LOGIN_USUARIO=${user}`);
    console.log(`LOGIN_SENHA_HASH=${hashPassword(password)}`);
    console.log(`SESSAO_SEGREDO=${randomBytes(32).toString("base64url")}`);
    console.log("\nDepois reinicie o sistema.");
  } finally {
    terminal.close();
  }
}

main().catch((error: unknown) => {
  console.error(`\n${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
