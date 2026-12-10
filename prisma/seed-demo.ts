// =============================================================================
//  DADOS FICTÍCIOS DE DEMONSTRAÇÃO
// =============================================================================
// Gera setores, usuários e PRs fictícios no banco de DEMONSTRAÇÃO, para ver o
// Dashboard, os PRs e o Histórico funcionando com volume e variedade de casos
// (transferências, mudanças de prioridade, pendências, reaberturas, cancelamentos,
// comentários públicos e internos).
//
// Segurança: o script se recusa a rodar se o banco de destino não terminar
// em "_demo". O banco real (gestao_ti) nunca é tocado.
//
// Os dados são simulados de forma reprodutível (mesma "semente" -> mesmo
// resultado), com datas relativas ao momento da execução, e seguem as mesmas
// regras que o sistema real seguirá (SLA, histórico de eventos, primeira resposta).
//
// Uso: npm run db:demo   (recria o banco de demonstração por completo)
import "dotenv/config";
import { createPrismaClient } from "../src/lib/db";
import { seedDemoMaintenances, seedDemoPrinters, seedDemoTicketPrinters, seedDemoToners } from "./seed-demo-printers";
import { seedDemoAccess } from "./seed-demo-access";
import { seedDemoKnowledge } from "./seed-demo-knowledge";
import { seedDemoSupplyHistory } from "./seed-demo-supplies";
import type { Prisma } from "../src/generated/prisma/client";
import { TicketEventType, TicketStatus, UserRole } from "../src/generated/prisma/enums";
import { deadlinesAtOpening, deadlinesOnPriorityChange } from "../src/modules/tickets/domain/sla";

const DAYS_OF_HISTORY = 550; // ~18 meses: permite comparar trimestres e anos no Histórico
const RANDOM_SEED = 20261124;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const BRT_OFFSET = -3 * HOUR; // horário de Brasília, para simular expediente

/** Soluções possíveis para cada título (textos fictícios, para a pesquisa de soluções anteriores). */
const SOLUTIONS: Record<string, readonly string[]> = {
  "Computador não liga": [
    "Fonte de alimentação substituída. Equipamento ligou normalmente e foi testado com o usuário.",
    "Cabo de energia e filtro de linha trocados; o computador voltou a ligar.",
  ],
  "Monitor sem imagem": [
    "Cabo de vídeo substituído e driver da placa de vídeo reinstalado.",
    "Monitor trocado por unidade reserva; o antigo foi enviado para conserto.",
  ],
  "Teclado com teclas falhando": [
    "Teclado substituído por unidade nova do estoque.",
    "Teclado limpo e conector USB trocado de porta; teclas voltaram a responder.",
  ],
  "Notebook muito lento": [
    "Memória RAM ampliada para 16 GB e disco trocado por SSD. Desempenho normalizado.",
    "Programas desnecessários removidos da inicialização e sistema atualizado.",
  ],
  "Solicitação de mouse novo": ["Mouse novo entregue ao usuário.", "Mouse sem fio configurado e entregue ao usuário."],
  "Erro ao abrir o sistema ERP": [
    "Cache do sistema ERP limpo e perfil do usuário recriado. Erro não voltou a ocorrer.",
    "Cliente do ERP reinstalado na versão homologada pelo fornecedor.",
  ],
  "Instalação de software solicitada": [
    "Programa instalado após aprovação do gestor e licença registrada.",
    "Programa instalado pela central de software e atalho criado na área de trabalho.",
  ],
  "Planilha travando ao salvar": [
    "Office reparado e suplementos desativados; a planilha salva normalmente.",
    "Planilha dividida em arquivos menores e salvamento automático ajustado.",
  ],
  "Atualização do antivírus": [
    "Atualização do antivírus forçada e verificação completa executada sem ameaças.",
    "Agente do antivírus reinstalado e reconectado ao servidor central.",
  ],
  "Licença do Office expirada": [
    "Licença renovada no portal do fornecedor e ativada na máquina do usuário.",
    "Conta do usuário associada à licença corporativa e Office reativado.",
  ],
  "Sem acesso à internet": [
    "Cabo de rede substituído e porta do switch reconfigurada.",
    "Configuração de IP corrigida para automático (DHCP); acesso restabelecido.",
  ],
  "Wi-Fi instável na sala de reuniões": [
    "Ponto de acesso Wi-Fi reiniciado e canal alterado para evitar interferência.",
    "Novo ponto de acesso instalado para cobrir a sala de reuniões.",
  ],
  "Pasta de rede inacessível": [
    "Mapeamento da pasta de rede refeito com as credenciais corretas.",
    "Permissões da pasta restauradas no servidor de arquivos.",
  ],
  "VPN não conecta": [
    "Cliente da VPN reinstalado e certificado renovado.",
    "Senha da VPN sincronizada com a do usuário e conexão testada de casa.",
  ],
  "Impressora não imprime": [
    "Fila de impressão limpa, spooler reiniciado e driver da impressora reinstalado.",
    "Impressora reconfigurada com IP fixo e adicionada novamente no computador.",
  ],
  "Papel atolado na impressora": [
    "Papel atolado removido e rolete de alimentação limpo. Impressão de teste ok.",
    "Sensor de papel limpo e bandeja ajustada; impressora voltou a funcionar.",
  ],
  "Toner acabando": ["Toner substituído e contador zerado no painel da impressora.", "Toner de reserva instalado e novo pedido feito ao fornecedor."],
  "Scanner não envia para e-mail": [
    "Configuração de envio para e-mail (SMTP) da multifuncional corrigida.",
    "Senha da conta de envio da multifuncional atualizada.",
  ],
  "Redefinição de senha": ["Senha redefinida e usuário orientado a trocar no primeiro acesso.", "Senha redefinida por telefone após confirmação de identidade."],
  "Acesso a pasta compartilhada": [
    "Permissão de leitura e gravação concedida na pasta, com aprovação do gestor.",
    "Usuário incluído no grupo de acesso da pasta do setor.",
  ],
  "Usuário bloqueado": [
    "Usuário desbloqueado no Active Directory após confirmação de identidade.",
    "Usuário desbloqueado e senha salva antiga removida do celular, que causava o bloqueio.",
  ],
  "Criação de acesso para novo colaborador": [
    "Conta criada com os grupos de acesso do setor e entregue ao gestor.",
    "Usuário, e-mail e acesso ao ERP criados conforme o perfil do cargo.",
  ],
  "Caixa de e-mail cheia": ["Mensagens antigas arquivadas e cota da caixa ampliada.", "Arquivamento automático configurado para mensagens com mais de um ano."],
  "Não recebe e-mails externos": [
    "Regra de filtro que movia e-mails externos removida e domínio liberado no anti-spam.",
    "Redirecionamento indevido removido da caixa do usuário.",
  ],
  "Configurar assinatura de e-mail": ["Assinatura padrão configurada no Outlook e no webmail.", "Modelo de assinatura da empresa aplicado à conta do usuário."],
  "E-mail no celular": [
    "Conta de e-mail configurada no celular com autenticação em dois fatores.",
    "Aplicativo do Outlook instalado no celular e conta configurada.",
  ],
  "Ramal sem linha": ["Ramal reconfigurado na central e aparelho reiniciado.", "Cabo do telefone substituído; ramal voltou a dar sinal."],
  "Transferência de ramal": ["Transferência de ramal configurada conforme solicitado.", "Ramal movido para a nova mesa e testado com o usuário."],
  "Headset com chiado": ["Headset substituído por modelo com cancelamento de ruído.", "Driver de áudio atualizado e entrada do headset trocada de porta."],
  "Dúvida sobre procedimento": [
    "Procedimento explicado ao usuário e documentação enviada por e-mail.",
    "Usuário orientado sobre o formulário de solicitação de equipamentos.",
  ],
  "Apoio para reunião por vídeo": ["Sala preparada e chamada de vídeo testada antes da reunião.", "Técnico acompanhou o início da reunião e ajustou câmera e áudio."],
  "Mudança de estação de trabalho": [
    "Estação de trabalho transferida e equipamentos reconectados na nova mesa.",
    "Equipamentos levados para a nova mesa e ponto de rede ativado.",
  ],
};

/** Descrição de cada título (o problema relatado), completada com quando começou e o que já foi tentado. */
const DESCRIPTIONS: Record<string, string> = {
  "Computador não liga": "O computador não liga: aperto o botão e nenhuma luz acende.",
  "Monitor sem imagem": "O monitor fica com a tela preta, mas o computador parece ligado.",
  "Teclado com teclas falhando": "Algumas teclas do teclado não respondem ou repetem a letra.",
  "Notebook muito lento": "O notebook está muito lento para abrir programas e travando com frequência.",
  "Solicitação de mouse novo": "O mouse está com o clique falhando e o cursor pulando na tela.",
  "Erro ao abrir o sistema ERP": "O sistema ERP mostra uma mensagem de erro ao fazer login e fecha sozinho.",
  "Instalação de software solicitada": "Preciso que seja instalado um programa necessário para o meu trabalho.",
  "Planilha travando ao salvar": "O Excel trava ao salvar planilhas grandes e às vezes perde as alterações.",
  "Atualização do antivírus": "O antivírus mostra aviso de que está desatualizado.",
  "Licença do Office expirada": "O Office mostra que a licença expirou e não deixa editar documentos.",
  "Sem acesso à internet": "Estou sem acesso à internet; o ícone de rede mostra um alerta.",
  "Wi-Fi instável na sala de reuniões": "O Wi-Fi da sala de reuniões cai várias vezes durante as chamadas.",
  "Pasta de rede inacessível": "Não consigo abrir a pasta de rede do setor; aparece acesso negado.",
  "VPN não conecta": "A VPN não conecta quando estou trabalhando de casa.",
  "Impressora não imprime": "Mando imprimir e nada sai; os documentos ficam parados na fila.",
  "Papel atolado na impressora": "A impressora acusa papel atolado mesmo sem papel visível.",
  "Toner acabando": "A impressora avisa que o toner está acabando e a impressão está falhada.",
  "Scanner não envia para e-mail": "O scanner digitaliza, mas o e-mail com o arquivo não chega.",
  "Redefinição de senha": "Esqueci a senha de acesso ao computador e preciso redefinir.",
  "Acesso a pasta compartilhada": "Preciso de acesso a uma pasta compartilhada de outro setor.",
  "Usuário bloqueado": "Meu usuário foi bloqueado depois de algumas tentativas de senha.",
  "Criação de acesso para novo colaborador": "Um novo colaborador começa no setor e precisa de usuário, e-mail e acessos.",
  "Caixa de e-mail cheia": "Recebo aviso de que a caixa de e-mail está cheia e não chegam novas mensagens.",
  "Não recebe e-mails externos": "Não estou recebendo e-mails de clientes; os internos chegam normalmente.",
  "Configurar assinatura de e-mail": "Preciso configurar a assinatura padrão da empresa no e-mail.",
  "E-mail no celular": "Gostaria de configurar o e-mail corporativo no celular.",
  "Ramal sem linha": "O ramal está sem linha: não dá sinal ao tirar do gancho.",
  "Transferência de ramal": "Preciso transferir meu ramal para outra mesa.",
  "Headset com chiado": "O headset está com chiado e as pessoas não me ouvem bem.",
  "Dúvida sobre procedimento": "Tenho dúvida sobre como solicitar um equipamento novo.",
  "Apoio para reunião por vídeo": "Preciso de apoio para preparar uma reunião por vídeo com clientes.",
  "Mudança de estação de trabalho": "Vou mudar de mesa e preciso que os equipamentos sejam levados.",
};
const SINCE = ["Começou hoje cedo.", "Acontece desde ontem.", "Vem acontecendo há alguns dias.", "Começou depois da última atualização."];
const TRIED = ["Já reiniciei o computador.", "Já tentei desligar e ligar de novo.", "Um colega teve o mesmo problema.", ""];

const TRANSFER_REASONS = [
  "Redistribuição da carga de trabalho da equipe.",
  "Técnico com mais experiência nesse tipo de problema.",
  "Técnico anterior em férias.",
  "Atendimento presencial necessário no outro prédio.",
];
const PRIORITY_REASONS = [
  "Impacto maior do que o informado na abertura: afeta o setor inteiro.",
  "Usuário encontrou alternativa temporária; impacto reduzido.",
  "Prazo de entrega do setor depende da solução.",
  "Reclassificado após análise inicial.",
];
const REOPEN_REASONS = [
  "O problema voltou a acontecer depois da conclusão.",
  "A solução aplicada resolveu só parte do problema.",
  "O usuário informou que o erro reapareceu.",
];
const INTERNAL_NOTES = [
  "Nota interna: verificar garantia com o fornecedor antes de trocar a peça.",
  "Nota interna: equipamento com histórico de falhas; avaliar substituição.",
  "Nota interna: aguardar janela de manutenção para não parar o setor.",
];

// ---------------------------------------------------------------------------
// Gerador pseudoaleatório determinístico (mulberry32)
// ---------------------------------------------------------------------------
function createRandom(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (min: number, max: number) => min + next() * (max - min),
    int: (min: number, max: number) => Math.floor(min + next() * (max - min + 1)),
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
    weighted: <T>(items: readonly (readonly [T, number])[]) => {
      const total = items.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [item, w] of items) if ((r -= w) < 0) return item;
      return items[items.length - 1][0];
    },
  };
}

// ---------------------------------------------------------------------------
// Cadastros fictícios
// ---------------------------------------------------------------------------
const SECTORS = [
  ["Administrativo", 14],
  ["Financeiro", 12],
  ["Recursos Humanos", 8],
  ["Comercial", 18],
  ["Produção", 22],
  ["Logística", 13],
  ["Jurídico", 5],
  ["Diretoria", 8],
] as const;

const TECHNICIANS = [
  ["Carlos Mendes", 30],
  ["Juliana Rocha", 26],
  ["Rafael Lima", 20],
  ["Patrícia Alves", 15],
  ["Bruno Teixeira", 9],
] as const;

const FIRST_NAMES = ["Ana", "Bruno", "Camila", "Diego", "Eduarda", "Felipe", "Gabriela", "Henrique", "Isabela", "João", "Larissa", "Marcos", "Natália", "Otávio", "Paula", "Renato", "Sabrina", "Thiago", "Vanessa", "William"];
const LAST_NAMES = ["Almeida", "Barbosa", "Cardoso", "Dias", "Esteves", "Ferreira", "Gomes", "Martins", "Nogueira", "Oliveira", "Pereira", "Ribeiro", "Santos", "Vieira"];

const TITLES: Record<string, readonly string[]> = {
  Hardware: ["Computador não liga", "Monitor sem imagem", "Teclado com teclas falhando", "Notebook muito lento", "Solicitação de mouse novo"],
  Software: ["Erro ao abrir o sistema ERP", "Instalação de software solicitada", "Planilha travando ao salvar", "Atualização do antivírus", "Licença do Office expirada"],
  "Rede e Internet": ["Sem acesso à internet", "Wi-Fi instável na sala de reuniões", "Pasta de rede inacessível", "VPN não conecta"],
  Impressoras: ["Impressora não imprime", "Papel atolado na impressora", "Toner acabando", "Scanner não envia para e-mail"],
  "Acessos e Senhas": ["Redefinição de senha", "Acesso a pasta compartilhada", "Usuário bloqueado", "Criação de acesso para novo colaborador"],
  "E-mail": ["Caixa de e-mail cheia", "Não recebe e-mails externos", "Configurar assinatura de e-mail", "E-mail no celular"],
  Telefonia: ["Ramal sem linha", "Transferência de ramal", "Headset com chiado"],
  Outros: ["Dúvida sobre procedimento", "Apoio para reunião por vídeo", "Mudança de estação de trabalho"],
};
const CATEGORY_WEIGHTS: Record<string, number> = {
  Hardware: 16, Software: 22, "Rede e Internet": 12, Impressoras: 15,
  "Acessos e Senhas": 18, "E-mail": 8, Telefonia: 4, Outros: 5,
};
const PRIORITY_WEIGHTS: Record<number, number> = { 1: 7, 2: 21, 3: 46, 4: 26 }; // por nível

// ---------------------------------------------------------------------------
// Segurança: só roda em banco "_demo"
// ---------------------------------------------------------------------------
function assertDemoDatabase(url: string) {
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_demo")) {
    throw new Error(`Recusado: o banco "${dbName}" não é de demonstração (precisa terminar em "_demo").`);
  }
  return dbName;
}

async function main() {
  const url = process.env.DEMO_DATABASE_URL;
  if (!url) throw new Error("DEMO_DATABASE_URL não definida.");
  const dbName = assertDemoDatabase(url);
  const db = createPrismaClient(url);
  const rnd = createRandom(RANDOM_SEED);
  const now = Date.now();

  try {
    const priorities = await db.priority.findMany({ orderBy: { level: "asc" } });
    const categories = await db.category.findMany();
    if (priorities.length === 0 || categories.length === 0) {
      throw new Error("Prioridades/categorias ausentes. Rode o seed de configuração antes.");
    }

    console.log(`→ Limpando dados operacionais de "${dbName}"...`);
    await db.$executeRawUnsafe(
      'TRUNCATE TABLE "notificacoes", "notificacoes_desativadas", "acesso_eventos", "acesso_segredos", "acessos", "acesso_categorias", "base_avaliacoes", "base_sugestoes", "base_versoes", "base_artigo_tags", "base_artigo_prs", "base_artigo_impressoras", "base_artigo_modelos_impressora", "base_artigo_modelos_toner", "base_artigo_fabricantes", "base_artigos", "base_tags", "movimentacoes_estoque", "instalacoes_suprimento", "suprimento_eventos", "estoque_suprimentos", "compatibilidade_toner", "modelos_toner", "impressora_eventos", "manutencoes", "impressoras", "modelos_impressora", "fabricantes", "pr_eventos", "pr_comentarios", "prs", "usuarios", "setores" RESTART IDENTITY',
    );

    // --- Setores e usuários ------------------------------------------------
    await db.sector.createMany({ data: SECTORS.map(([name]) => ({ name })) });
    const sectors = await db.sector.findMany();
    const sectorByName = new Map(sectors.map((s) => [s.name, s]));
    const ti = await db.sector.create({ data: { name: "Tecnologia da Informação" } });

    await db.user.create({
      data: { name: "Marina Costa", email: "marina.costa@exemplo.demo", role: UserRole.ADMIN, sectorId: ti.id },
    });
    await db.user.createMany({
      data: TECHNICIANS.map(([name]) => ({
        name,
        email: `${slug(name)}@exemplo.demo`,
        role: UserRole.TECNICO,
        sectorId: ti.id,
      })),
    });

    const requesterData: Prisma.UserCreateManyInput[] = [];
    const usedEmails = new Set<string>();
    while (requesterData.length < 36) {
      const name = `${rnd.pick(FIRST_NAMES)} ${rnd.pick(LAST_NAMES)}`;
      const email = `${slug(name)}@exemplo.demo`;
      if (usedEmails.has(email)) continue;
      usedEmails.add(email);
      const sectorName = rnd.weighted(SECTORS.map(([n, w]) => [n, w] as const));
      requesterData.push({ name, email, role: UserRole.SOLICITANTE, sectorId: sectorByName.get(sectorName)!.id });
    }
    await db.user.createMany({ data: requesterData });

    const users = await db.user.findMany();
    const technicians = TECHNICIANS.map(([name, weight]) => [users.find((u) => u.name === name)!, weight] as const);
    const requesters = users.filter((u) => u.role === UserRole.SOLICITANTE);

    // --- Simulação dos PRs ------------------------------------------------
    const tickets: Prisma.TicketCreateManyInput[] = [];
    const comments: Prisma.TicketCommentCreateManyInput[] = [];
    const events: Prisma.TicketEventCreateManyInput[] = [];
    const sequenceByYear = new Map<number, number>();
    let commentId = 0;

    const startDay = startOfBrtDay(now - DAYS_OF_HISTORY * 24 * HOUR);
    for (let day = startDay; day <= now; day += 24 * HOUR) {
      // "day" é o instante (UTC) da meia-noite em Brasília.
      const weekday = new Date(day + BRT_OFFSET).getUTCDay(); // 0 = domingo
      const isWeekend = weekday === 0 || weekday === 6;
      const count = isWeekend ? (rnd.chance(0.3) ? 1 : 0) : rnd.int(4, 10);

      // Aberturas em horário de expediente (8h às 18h de Brasília).
      const openings = Array.from({ length: count }, () => day + rnd.between(8, 18) * HOUR)
        .filter((t) => t <= now)
        .sort((a, b) => a - b);

      for (const openedAt of openings) {
        const ticketId = tickets.length + 1;
        const year = new Date(openedAt + BRT_OFFSET).getUTCFullYear();
        const seq = (sequenceByYear.get(year) ?? 0) + 1;
        sequenceByYear.set(year, seq);

        const level = rnd.weighted(Object.entries(PRIORITY_WEIGHTS).map(([l, w]) => [Number(l), w] as const));
        const priority = priorities.find((p) => p.level === level) ?? priorities[priorities.length - 1];
        const categoryName = rnd.weighted(Object.entries(CATEGORY_WEIGHTS));
        const category = categories.find((c) => c.name === categoryName) ?? rnd.pick(categories);
        const requester = rnd.pick(requesters);
        let tech = rnd.weighted(technicians);
        const title = rnd.pick(TITLES[category.name] ?? TITLES.Outros);
        const description = [DESCRIPTIONS[title] ?? "Problema relatado pelo usuário.", rnd.pick(SINCE), rnd.pick(TRIED)]
          .filter(Boolean)
          .join(" ");
        const solutions = SOLUTIONS[title] ?? ["Problema resolvido e testado com o solicitante."];
        const initial = deadlinesAtOpening(new Date(openedAt), priority);

        const state = {
          status: TicketStatus.ABERTO as TicketStatus,
          assigneeId: null as number | null,
          firstResponseAt: null as number | null,
          closedAt: null as number | null,
          priorityId: priority.id,
          dueAt: initial.dueAt,
          responseDueAt: initial.responseDueAt,
        };
        let clock = openedAt;
        // Registra um evento somente se já "aconteceu" (não gera eventos no futuro).
        const happen = (at: number) => {
          if (at > now) return false;
          clock = at;
          return true;
        };
        const changeStatus = (to: TicketStatus, actorId: number, detail?: string) => {
          events.push({ ticketId, actorId, type: TicketEventType.STATUS_ALTERADO, fromStatus: state.status, toStatus: to, detail, createdAt: new Date(clock) });
          state.status = to;
          if (to === TicketStatus.CONCLUIDO || to === TicketStatus.CANCELADO) state.closedAt = clock;
          markFirstResponse(actorId);
        };
        const markFirstResponse = (actorId: number) => {
          if (state.firstResponseAt === null && actorId !== requester.id) state.firstResponseAt = clock;
        };
        const comment = (authorId: number, body: string, visibility: "PUBLICO" | "INTERNO" = "PUBLICO") => {
          commentId += 1;
          comments.push({ id: commentId, ticketId, authorId, body, visibility, createdAt: new Date(clock) });
          events.push({ ticketId, actorId: authorId, type: TicketEventType.COMENTARIO, commentId, createdAt: new Date(clock) });
          markFirstResponse(authorId);
        };

        events.push({ ticketId, actorId: requester.id, type: TicketEventType.CRIADO, toStatus: TicketStatus.ABERTO, createdAt: new Date(openedAt) });

        simulate: {
          // 1) Atribuição: maioria dentro do prazo de resposta; ~12% estoura.
          const responseFactor = rnd.chance(0.12) ? rnd.between(1.1, 2.5) : rnd.between(0.05, 0.9);
          if (!happen(clock + priority.responseSlaMinutes * MINUTE * responseFactor)) break simulate;
          events.push({ ticketId, actorId: tech.id, type: TicketEventType.ATRIBUIDO, fromAssigneeId: null, toAssigneeId: tech.id, createdAt: new Date(clock) });
          state.assigneeId = tech.id;
          markFirstResponse(tech.id);

          // Cancelamento ocasional (~3%)
          if (rnd.chance(0.03)) {
            if (!happen(clock + rnd.between(10, 120) * MINUTE)) break simulate;
            comment(tech.id, "PR cancelado: solicitação duplicada.");
            changeStatus(TicketStatus.CANCELADO, tech.id, "Solicitação duplicada de outro PR.");
            break simulate;
          }

          // 2) Início do atendimento
          if (!happen(clock + rnd.between(5, 40) * MINUTE)) break simulate;
          changeStatus(TicketStatus.EM_ANDAMENTO, tech.id);

          // Reclassificação de prioridade ocasional (~6%)
          if (rnd.chance(0.06)) {
            const other = rnd.pick(priorities.filter((p) => p.id !== state.priorityId));
            if (!happen(clock + rnd.between(5, 30) * MINUTE)) break simulate;
            // Mesma política de prazos do sistema real (domain/sla.ts).
            const current = priorities.find((p) => p.id === state.priorityId)!;
            const next = deadlinesOnPriorityChange(
              { openedAt: new Date(openedAt), dueAt: state.dueAt, responseDueAt: state.responseDueAt },
              current,
              other,
              new Date(clock),
            );
            const responseDueAt = state.firstResponseAt === null ? next.responseDueAt : state.responseDueAt;
            events.push({
              ticketId,
              actorId: tech.id,
              type: TicketEventType.PRIORIDADE_ALTERADA,
              fromPriorityId: state.priorityId,
              toPriorityId: other.id,
              fromDueAt: state.dueAt,
              toDueAt: next.dueAt,
              fromResponseDueAt: state.responseDueAt,
              toResponseDueAt: responseDueAt,
              detail: rnd.chance(0.7) ? rnd.pick(PRIORITY_REASONS) : null,
              createdAt: new Date(clock),
            });
            state.priorityId = other.id;
            state.dueAt = next.dueAt;
            state.responseDueAt = responseDueAt;
          }

          if (rnd.chance(0.35)) {
            if (!happen(clock + rnd.between(10, 90) * MINUTE)) break simulate;
            comment(tech.id, "Analisando o problema. Retorno em breve.");
          }

          // Transferência de responsável ocasional (~10%), com motivo (às vezes não informado).
          if (rnd.chance(0.1)) {
            const others = technicians.filter(([u]) => u.id !== tech.id);
            const next = rnd.weighted(others);
            if (!happen(clock + rnd.between(15, 240) * MINUTE)) break simulate;
            events.push({
              ticketId,
              actorId: rnd.chance(0.5) ? tech.id : next.id,
              type: TicketEventType.ATRIBUIDO,
              fromAssigneeId: tech.id,
              toAssigneeId: next.id,
              detail: rnd.chance(0.8) ? rnd.pick(TRANSFER_REASONS) : null,
              createdAt: new Date(clock),
            });
            tech = next;
            state.assigneeId = next.id;
          }

          // Nota interna da equipe (~8%): visível só para técnicos e administradores.
          if (rnd.chance(0.08)) {
            if (!happen(clock + rnd.between(5, 60) * MINUTE)) break simulate;
            comment(tech.id, rnd.pick(INTERNAL_NOTES), "INTERNO");
          }

          // Pendência ocasional (~22%): aguardando o solicitante
          if (rnd.chance(0.22)) {
            if (!happen(clock + rnd.between(20, 180) * MINUTE)) break simulate;
            comment(tech.id, "Aguardando retorno do solicitante.");
            changeStatus(TicketStatus.PENDENTE, tech.id, "Aguardando informações do solicitante.");
            // Algumas pendências se arrastam por dias (solicitante demora a responder).
            const pendingHours = rnd.chance(0.3) ? rnd.between(24, 240) : rnd.between(1, 30);
            if (!happen(clock + pendingHours * HOUR)) break simulate;
            comment(requester.id, "Informações enviadas.");
            changeStatus(TicketStatus.EM_ANDAMENTO, tech.id);
          }

          // 3) Conclusão: ~76% dentro do prazo de resolução, ~14% com pequeno
          //    atraso e ~10% que se arrastam muito (backlog).
          const resolutionFactor = rnd.weighted([
            [rnd.between(0.15, 0.95), 76],
            [rnd.between(1.05, 3), 14],
            [rnd.between(3, 30), 10],
          ] as const);
          const slaWindow = state.dueAt.getTime() - openedAt;
          const target = Math.max(openedAt + slaWindow * resolutionFactor, clock + 10 * MINUTE);
          if (!happen(target)) break simulate;
          changeStatus(TicketStatus.CONCLUIDO, tech.id, rnd.pick(solutions));

          // Reabertura ocasional (~4%), dentro dos 30 dias permitidos, e nova conclusão.
          if (rnd.chance(0.04)) {
            if (!happen(clock + rnd.between(4, 240) * HOUR)) break simulate;
            comment(requester.id, "O problema voltou a acontecer.");
            events.push({
              ticketId,
              actorId: tech.id,
              type: TicketEventType.STATUS_ALTERADO,
              fromStatus: TicketStatus.CONCLUIDO,
              toStatus: TicketStatus.EM_ANDAMENTO,
              detail: rnd.pick(REOPEN_REASONS),
              createdAt: new Date(clock),
            });
            state.status = TicketStatus.EM_ANDAMENTO;
            state.closedAt = null;
            if (!happen(clock + rnd.between(1, 48) * HOUR)) break simulate;
            changeStatus(TicketStatus.CONCLUIDO, tech.id, rnd.pick(solutions));
          }
        }

        tickets.push({
          id: ticketId,
          number: `PR-${year}-${String(seq).padStart(4, "0")}`,
          title,
          description,
          status: state.status,
          priorityId: state.priorityId,
          categoryId: category.id,
          requesterId: requester.id,
          assigneeId: state.assigneeId,
          sectorId: requester.sectorId!,
          openedAt: new Date(openedAt),
          firstResponseAt: state.firstResponseAt === null ? null : new Date(state.firstResponseAt),
          responseDueAt: state.responseDueAt,
          dueAt: state.dueAt,
          closedAt: state.closedAt === null ? null : new Date(state.closedAt),
        });
      }
    }

    console.log(`→ Gravando ${tickets.length} PRs, ${comments.length} comentários e ${events.length} eventos...`);
    await db.$transaction(async (tx) => {
      await tx.ticket.createMany({ data: tickets });
      await tx.ticketComment.createMany({ data: comments });
      await tx.ticketEvent.createMany({ data: events });
      // Numeração: o próximo PR aberto no sistema continua a sequência de cada ano.
      for (const [year, last] of sequenceByYear) {
        await tx.ticketCounter.upsert({ where: { year }, create: { year, last }, update: { last } });
      }
      // IDs foram definidos manualmente; ajusta os contadores para os próximos registros.
      for (const table of ["prs", "pr_comentarios"]) {
        await tx.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"${table}"', 'id'), GREATEST((SELECT MAX(id) FROM "${table}"), 1))`,
        );
      }
    }, { timeout: 120_000 });

    console.log(`→ Cadastrando ${await seedDemoPrinters(db)} impressoras fictícias...`);
    console.log(`→ Cadastrando ${await seedDemoToners(db)} toners fictícios...`);
    console.log(`→ Registrando ${await seedDemoMaintenances(db)} manutenções fictícias...`);
    console.log(`→ Vinculando impressoras a ${await seedDemoTicketPrinters(db)} PRs fictícios...`);
    console.log(`→ Registrando ${await seedDemoSupplyHistory(db)} instalações fictícias de toner...`);
    console.log(`→ Escrevendo ${await seedDemoKnowledge(db)} artigos fictícios da Base de Conhecimento...`);
    console.log(`→ Cadastrando ${await seedDemoAccess(db)} acessos fictícios no cofre...`);

    const byStatus = await db.ticket.groupBy({ by: ["status"], _count: true });
    console.log("✔ Demonstração pronta. PRs por status:");
    for (const row of byStatus) console.log(`   ${row.status.padEnd(13)} ${row._count}`);
  } finally {
    await db.$disconnect();
  }
}

function slug(name: string) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, ".");
}

function startOfBrtDay(t: number) {
  const local = t + BRT_OFFSET;
  return local - (local % (24 * HOUR)) - BRT_OFFSET;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
