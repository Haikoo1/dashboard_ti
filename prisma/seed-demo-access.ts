// Cofre de acessos FICTÍCIO do banco de demonstração: categorias, acessos com endereços de exemplo e
// senhas inventadas (cifradas pelo próprio service, como no uso real), mais um histórico de uso
// (aberturas, revelações, cópia, troca de senha, tentativa negada). Tudo gravado pelos services da
// aplicação. Sem sorteio.
//
// Nada aqui é credencial verdadeira: nomes de servidor terminam em .example/.test/.local e as
// senhas seguem o padrão "Demo-Ficticia-NN". Para as senhas serem cifradas é preciso
// APP_DATA_MODE=demo e ACESSOS_CHAVE_DEMO no .env (o `npm run db:demo` já define o modo). Sem a
// chave, os acessos são criados sem senha e o script avisa.
import type { PrismaClient } from "../src/generated/prisma/client";
import { assertVaultAllowed } from "../src/modules/access/domain/identity-trust";
import { VaultError } from "../src/modules/access/domain/crypto";
import { AccessError } from "../src/modules/access/domain/rules";
import { archiveAccess, createAccess, updateAccess } from "../src/modules/access/service/access-service";
import { createAccessCategory } from "../src/modules/access/service/category-service";
import { recordSecretCopy, revealSecret } from "../src/modules/access/service/reveal-service";
import { setAccessSecret } from "../src/modules/access/service/secret-service";
import { openAccess } from "../src/modules/access/service/view-service";

const CATEGORIES = [
  { name: "Servidores", description: "Painéis e consoles de servidores (exemplos fictícios)", sortOrder: 1 },
  { name: "Rede e Wi-Fi", description: "Roteadores, switches e pontos de acesso", sortOrder: 2 },
  { name: "E-mail e nuvem", description: "Contas administrativas de serviços online", sortOrder: 3 },
  { name: "Sistemas internos", description: "Sistemas usados pela empresa", sortOrder: 4 },
  { name: "Impressoras e equipamentos", description: "Painéis web de impressoras e outros equipamentos", sortOrder: 5 },
] as const;

type Spec = {
  name: string;
  category: (typeof CATEGORIES)[number]["name"];
  url?: string;
  username?: string;
  description?: string;
  notes?: string;
  visibility?: "EQUIPE_TI" | "SOMENTE_ADMIN";
  /** Senha fictícia. Ausente = acesso sem senha guardada. */
  secret?: string;
  /** Situação final. */
  archived?: boolean;
};

const SPECS: Spec[] = [
  {
    name: "Painel do servidor de arquivos",
    category: "Servidores",
    url: "https://arquivos.demo.example:8443",
    username: "admin.demo",
    description: "Console web do servidor de arquivos (exemplo fictício).",
    notes: "Acesso de exemplo. A senha é fictícia e existe só no banco de demonstração.",
    secret: "Demo-Ficticia-01",
  },
  {
    name: "Servidor de backup",
    category: "Servidores",
    url: "https://backup.demo.example",
    username: "operador.backup",
    description: "Rotina de backup noturno (exemplo fictício).",
    visibility: "SOMENTE_ADMIN",
    secret: "Demo-Ficticia-02",
  },
  {
    name: "Roteador da matriz",
    category: "Rede e Wi-Fi",
    url: "roteador.demo.example:8080",
    username: "suporte",
    description: "Painel do roteador principal (exemplo fictício).",
    secret: "Demo-Ficticia-03",
  },
  {
    name: "Ponto de acesso Wi-Fi do depósito",
    category: "Rede e Wi-Fi",
    url: "http://wifi-deposito.demo.local",
    username: "admin",
    secret: "Demo-Ficticia-04",
  },
  {
    name: "Conta administrativa de e-mail",
    category: "E-mail e nuvem",
    url: "https://mail.demo.example/admin",
    username: "postmaster@demo.example",
    description: "Administração das caixas de e-mail (exemplo fictício).",
    visibility: "SOMENTE_ADMIN",
    secret: "Demo-Ficticia-05",
  },
  {
    name: "Sistema de chamados interno",
    category: "Sistemas internos",
    url: "https://chamados.demo.example",
    username: "svc.chamados",
    description: "Conta de serviço (exemplo fictício).",
    secret: "Demo-Ficticia-06",
  },
  {
    name: "Painel da impressora do financeiro",
    category: "Impressoras e equipamentos",
    url: "http://impressora-financeiro.demo.local",
    username: "admin",
    description: "Painel web da impressora (exemplo fictício). Sem senha guardada: usa a padrão do fabricante.",
  },
  {
    name: "Servidor de testes antigo",
    category: "Servidores",
    url: "https://teste-antigo.demo.example",
    username: "root.demo",
    description: "Desativado (exemplo de acesso arquivado).",
    secret: "Demo-Ficticia-07",
    archived: true,
  },
];

/** O cofre aceita senhas neste banco, com o modo e a chave atuais? Devolve o motivo (só o código, nunca valor). */
async function vaultReady(db: PrismaClient): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    await assertVaultAllowed(db);
    return { ok: true };
  } catch (e) {
    // Só recusa do cofre vira aviso; erro de conexão ou de programação sobe.
    if (e instanceof VaultError || e instanceof AccessError) return { ok: false, reason: e.code };
    throw e;
  }
}

/** Cria o cofre fictício. Devolve quantos acessos criou (0 se já havia algum). */
export async function seedDemoAccess(db: PrismaClient): Promise<number> {
  if ((await db.access.count()) > 0) return 0;
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  const technicians = await db.user.findMany({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });

  const ready = await vaultReady(db);
  const withSecrets = ready.ok;
  if (!ready.ok) {
    console.log(
      `   ! Cofre sem chave ou fora do modo demonstração (${ready.reason}): os acessos serão criados SEM senha.\n` +
        "     Para guardar senhas fictícias, defina ACESSOS_CHAVE_DEMO no .env e rode `npm run db:demo`.",
    );
  }

  const categoryIds = new Map<string, number>();
  for (const c of CATEGORIES) categoryIds.set(c.name, (await createAccessCategory(db, admin.id, { ...c, active: "on" })).id);

  const created = new Map<string, number>();
  for (const spec of SPECS) {
    const record = await createAccess(
      db,
      admin.id,
      {
        name: spec.name,
        categoryId: categoryIds.get(spec.category)!,
        url: spec.url,
        username: spec.username,
        description: spec.description,
        notes: spec.notes,
        visibility: spec.visibility ?? "EQUIPE_TI",
      },
      { secret: withSecrets ? spec.secret : undefined },
    );
    created.set(spec.name, record.id);
  }
  const id = (name: string) => created.get(name)!;

  // Histórico de uso: o administrador ajusta um acesso e troca uma senha; os técnicos abrem, revelam e copiam.
  const router = await db.access.findUniqueOrThrow({ where: { id: id("Roteador da matriz") } });
  await updateAccess(db, admin.id, {
    id: router.id,
    name: router.name,
    categoryId: router.categoryId,
    url: router.url ?? undefined,
    username: router.username ?? undefined,
    description: "Painel do roteador principal (exemplo fictício). Firmware atualizado.",
    visibility: router.visibility,
    expectedUpdatedAt: router.updatedAt,
  });
  if (withSecrets) await setAccessSecret(db, admin.id, { id: id("Ponto de acesso Wi-Fi do depósito"), secret: "Demo-Ficticia-04-trocada" });

  for (const [i, tech] of technicians.slice(0, 3).entries()) {
    await openAccess(db, tech.id, { id: id("Painel do servidor de arquivos") });
    await openAccess(db, tech.id, { id: id(i === 0 ? "Roteador da matriz" : "Sistema de chamados interno") });
    if (withSecrets && i < 2) {
      await revealSecret(db, tech.id, { id: id("Roteador da matriz") });
      if (i === 0) await recordSecretCopy(db, tech.id, { id: id("Roteador da matriz") });
    }
  }
  // Tentativa negada de exemplo: técnico tentando abrir um acesso "Somente administradores".
  if (technicians[0]) {
    await openAccess(db, technicians[0].id, { id: id("Servidor de backup") }).catch((e: unknown) => {
      if (!(e instanceof AccessError)) throw e;
    });
  }
  await openAccess(db, admin.id, { id: id("Conta administrativa de e-mail") });

  // Arquivar por último: depois de arquivado o acesso não aceita mais troca de senha nem revelação.
  for (const spec of SPECS.filter((s) => s.archived)) await archiveAccess(db, admin.id, { id: id(spec.name) });
  return SPECS.length;
}
