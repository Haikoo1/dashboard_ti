// Artigos FICTÍCIOS da Base de Conhecimento do banco de demonstração: um de cada situação
// (publicado, em revisão, rascunho, arquivado), com tags, destaque, consultas e versões.
// Tudo gravado pelos services da aplicação. Sem sorteio.
import type { PrismaClient } from "../src/generated/prisma/client";
import { changeArticleStatus, createArticle, updateArticle } from "../src/modules/knowledge/service/article-service";
import { createSuggestion, decideSuggestion } from "../src/modules/knowledge/service/review-service";

type Spec = {
  title: string;
  summary: string;
  content: string;
  type: string;
  category: string;
  tags: string;
  visibility?: "TODOS" | "EQUIPE_TI" | "SOMENTE_ADMIN";
  featured?: boolean;
  views?: number;
  /** Situação final do artigo. */
  final: "PUBLICADO" | "EM_REVISAO" | "RASCUNHO" | "ARQUIVADO";
  /** Texto corrigido depois da publicação (gera a versão 2). */
  revision?: { content: string; note: string };
};

const SPECS: Spec[] = [
  {
    title: "Como trocar o toner de uma impressora a laser",
    summary: "Passo a passo para trocar o toner sem sujar as mãos nem danificar o cilindro.",
    type: "Tutorial",
    category: "Toners e suprimentos",
    tags: "toner, impressora, troca",
    visibility: "TODOS",
    featured: true,
    views: 128,
    final: "PUBLICADO",
    content: `## Antes de começar

Tenha em mãos o toner novo, ainda lacrado, e um pano seco.

## Passo a passo

1. Desligue a impressora e aguarde 5 minutos para o fusor esfriar.
2. Abra a tampa frontal e retire o toner antigo puxando pela alça.
3. Agite o toner novo de lado a lado e remova a trava de transporte.
4. Encaixe o toner novo até ouvir o clique e feche a tampa.
5. Imprima uma página de teste.

> Descarte o toner antigo na caixa de coleta do almoxarifado.

Se a impressão sair com manchas, confira a seção sobre **limpeza do cilindro**.`,
    revision: {
      note: "Inclui o tempo de espera do fusor",
      content: `## Antes de começar

Tenha em mãos o toner novo, ainda lacrado, e um pano seco.

## Passo a passo

1. Desligue a impressora e aguarde 5 minutos para o fusor esfriar.
2. Abra a tampa frontal e retire o toner antigo puxando pela alça.
3. Agite o toner novo de lado a lado e remova a trava de transporte.
4. Encaixe o toner novo até ouvir o clique e feche a tampa.
5. Imprima uma página de teste.

> Descarte o toner antigo na caixa de coleta do almoxarifado.

Se a impressão sair com manchas, confira a seção sobre **limpeza do cilindro**.

Atenção: nunca toque no tambor de imagem (parte verde ou azul).`,
    },
  },
  {
    title: "Impressora não imprime: checklist rápido",
    summary: "O que conferir, em ordem, quando a impressora some da rede ou a fila trava.",
    type: "Solução de problema",
    category: "Impressoras",
    tags: "impressora, fila de impressão, rede",
    visibility: "EQUIPE_TI",
    views: 74,
    final: "PUBLICADO",
    content: `## Checklist

1. A impressora está ligada e sem erro no painel?
2. O cabo de rede está conectado (luz verde na porta)?
3. O IP da impressora responde ao ping?
4. A fila de impressão do Windows está travada?

Para limpar a fila, abra o PowerShell como administrador:

\`\`\`powershell
Stop-Service spooler
Remove-Item C:\\Windows\\System32\\spool\\PRINTERS\\* -Force
Start-Service spooler
\`\`\`

Se nada funcionar, abra um PR com o modelo e o número de patrimônio.`,
  },
  {
    title: "Configurar o Wi-Fi corporativo no notebook",
    summary: "Como conectar um notebook novo à rede Wi-Fi da empresa e testar a conexão.",
    type: "Guia de configuração",
    category: "Redes e Internet",
    tags: "wi-fi, rede, notebook",
    visibility: "TODOS",
    views: 41,
    final: "PUBLICADO",
    content: `## Conectar

1. Abra as configurações de rede e escolha a rede **CORP-WIFI**.
2. Entre com o usuário e a senha do domínio.
3. Aceite o certificado quando solicitado.

## Testar

| Teste | Comando | Resultado esperado |
| --- | --- | --- |
| Endereço IP | \`ipconfig\` | Faixa 10.20.x.x |
| Internet | \`ping 8.8.8.8\` | Resposta em menos de 50 ms |`,
  },
  {
    title: "Procedimento de reset de senha do domínio",
    summary: "Como redefinir a senha de um usuário do domínio com segurança e registrar o atendimento.",
    type: "Procedimento operacional",
    category: "Acessos",
    tags: "senha, domínio, acessos",
    visibility: "SOMENTE_ADMIN",
    views: 9,
    final: "PUBLICADO",
    content: `## Procedimento

1. Confirme a identidade do solicitante (nome, setor e matrícula).
2. No Active Directory, localize o usuário e escolha **Redefinir senha**.
3. Marque a opção de trocar a senha no próximo acesso.
4. Registre o atendimento no PR.`,
  },
  {
    title: "Padrão de nomes para computadores e impressoras",
    summary: "Regra de nomenclatura dos equipamentos para facilitar o inventário.",
    type: "Documentação técnica",
    category: "Procedimentos gerais",
    tags: "inventário, padrão, nomes",
    visibility: "EQUIPE_TI",
    final: "EM_REVISAO",
    content: `Use o formato **SETOR-TIPO-NN**, por exemplo \`FIN-NB-03\` para o terceiro notebook do Financeiro.

Impressoras seguem \`IMP-NN\`.`,
  },
  {
    title: "Perguntas frequentes sobre o sistema de PRs",
    summary: "Respostas rápidas para as dúvidas mais comuns de quem abre um pedido de requisição.",
    type: "FAQ",
    category: "Sistemas internos",
    tags: "prs, faq",
    visibility: "TODOS",
    final: "RASCUNHO",
    content: `## Como abrir um PR?

Use o botão **Novo PR** e descreva o problema com o máximo de detalhes.

## Quanto tempo leva?

Depende da prioridade: críticas respondem em até 1 hora.`,
  },
  {
    title: "Backup antigo em fita (descontinuado)",
    summary: "Procedimento do antigo backup em fita, mantido apenas como histórico.",
    type: "Procedimento operacional",
    category: "Servidores",
    tags: "backup, histórico",
    visibility: "EQUIPE_TI",
    final: "ARQUIVADO",
    content: `O backup em fita foi substituído pelo backup em nuvem. Este texto fica preservado apenas para consulta.`,
  },
];

export async function seedDemoKnowledge(db: PrismaClient, now = new Date()): Promise<number> {
  if ((await db.kbArticle.count()) > 0) return 0;
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN", active: true }, orderBy: { id: "asc" } });
  const technicians = await db.user.findMany({ where: { role: "TECNICO", active: true }, orderBy: { id: "asc" } });
  if (technicians.length === 0) return 0;
  const types = new Map((await db.kbType.findMany()).map((t) => [t.name, t.id]));
  const categories = new Map((await db.kbCategory.findMany()).map((c) => [c.name, c.id]));
  if (types.size === 0 || categories.size === 0) return 0;

  let created = 0;
  for (const [i, spec] of SPECS.entries()) {
    const author = technicians[i % technicians.length];
    const base = {
      title: spec.title,
      summary: spec.summary,
      content: spec.content,
      typeId: types.get(spec.type)!,
      categoryId: categories.get(spec.category)!,
      visibility: spec.visibility ?? "EQUIPE_TI",
      tags: spec.tags,
      featured: spec.featured ? "on" : "",
    };
    const article = await createArticle(db, author.id, base);
    created++;

    if (spec.final === "EM_REVISAO") await changeArticleStatus(db, author.id, { id: article.id, to: "EM_REVISAO" }, { now });
    if (spec.final === "PUBLICADO" || spec.final === "ARQUIVADO") {
      await changeArticleStatus(db, admin.id, { id: article.id, to: "PUBLICADO" }, { now });
      if (spec.revision) {
        await updateArticle(db, admin.id, { ...base, content: spec.revision.content, changeNote: spec.revision.note, id: article.id });
      }
      if (spec.views) await db.kbArticle.update({ where: { id: article.id }, data: { viewCount: spec.views } });
      if (spec.final === "ARQUIVADO") await changeArticleStatus(db, admin.id, { id: article.id, to: "ARQUIVADO" }, { now });
    }
  }
  await seedDemoSuggestions(db, admin.id, technicians.map((t) => t.id), now);
  await seedDemoTicketLinks(db, admin.id);
  await seedDemoEquipmentLinks(db);
  return created;
}

/** Uma sugestão pendente e uma recusada, para a fila de revisão não aparecer vazia na demonstração. */
async function seedDemoSuggestions(db: PrismaClient, adminId: number, technicianIds: number[], now: Date) {
  const articles = await db.kbArticle.findMany({ where: { status: "PUBLICADO" }, orderBy: { id: "asc" }, take: 2 });
  for (const [i, article] of articles.entries()) {
    const author = technicianIds.find((id) => id !== article.authorId);
    if (!author) return;
    const suggestion = await createSuggestion(db, author, {
      articleId: article.id,
      title: article.title,
      summary: article.summary,
      content: `${article.content}

## Observação da equipe

Confirme o resultado com o usuário antes de encerrar o atendimento.`,
      reason: i === 0 ? "Incluir a orientação de confirmar com o usuário antes de encerrar" : "Acrescentar o passo de confirmação ao final",
    });
    if (i === 1) await decideSuggestion(db, adminId, { id: suggestion.id, decision: "RECUSAR", note: "Esse passo já está no procedimento de atendimento" }, { now });
  }
}

/** Liga os artigos publicados a PRs concluídos que tratam do mesmo assunto (só referência; os PRs não mudam). */
async function seedDemoTicketLinks(db: PrismaClient, adminId: number) {
  const topics: { slug: string; word: string }[] = [
    { slug: "impressora-nao-imprime-checklist-rapido", word: "impressora" },
    { slug: "como-trocar-o-toner-de-uma-impressora-a-laser", word: "toner" },
  ];
  for (const topic of topics) {
    const article = await db.kbArticle.findUnique({ where: { slug: topic.slug }, select: { id: true } });
    if (!article) continue;
    const tickets = await db.ticket.findMany({
      where: { status: "CONCLUIDO", title: { contains: topic.word, mode: "insensitive" } },
      orderBy: { closedAt: "desc" },
      take: 2,
      select: { id: true },
    });
    for (const [i, t] of tickets.entries()) {
      await db.kbArticleTicket.create({ data: { articleId: article.id, ticketId: t.id, origin: i === 0 ? "SOLUCAO" : "MANUAL", createdById: adminId } });
    }
  }
}

/** Liga artigos a equipamentos do cadastro (só referência): o de toner a modelos de toner e o de impressora ao fabricante e a um modelo. */
async function seedDemoEquipmentLinks(db: PrismaClient) {
  const toner = await db.kbArticle.findUnique({ where: { slug: "como-trocar-o-toner-de-uma-impressora-a-laser" }, select: { id: true } });
  if (toner) {
    const models = await db.tonerModel.findMany({ orderBy: { id: "asc" }, take: 2, select: { id: true } });
    await db.kbArticleTonerModel.createMany({ data: models.map((m) => ({ articleId: toner.id, tonerId: m.id })), skipDuplicates: true });
  }
  const printer = await db.kbArticle.findUnique({ where: { slug: "impressora-nao-imprime-checklist-rapido" }, select: { id: true } });
  if (printer) {
    const model = await db.printerModel.findFirst({ orderBy: { id: "asc" }, select: { id: true, manufacturerId: true } });
    if (model) {
      await db.kbArticlePrinterModel.createMany({ data: [{ articleId: printer.id, modelId: model.id }], skipDuplicates: true });
      await db.kbArticleManufacturer.createMany({ data: [{ articleId: printer.id, manufacturerId: model.manufacturerId }], skipDuplicates: true });
    }
  }
}
