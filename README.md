# Sistema de Gestão de TI

Sistema de gerenciamento do departamento de TI, para uso local (sem login).
Módulos concluídos: **Dashboard** (Etapa 01), **Gerenciamento de PRs** (Etapa 02), **Histórico de PRs** (Etapa 03)
e **Gerenciamento de Impressoras** (Etapa 04).
Os demais itens do menu aparecem como "Em breve".

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Aplicação (interface + servidor) | Next.js 16 · React 19 · TypeScript |
| Estilo | Tailwind CSS 4 |
| Gráficos | Recharts 3 |
| Exportação | exceljs 4.4 (Excel) · @react-pdf/renderer 4.9 (PDF) |
| Banco de dados | PostgreSQL 18 (instância própria do projeto) |
| Acesso ao banco | Prisma 7 |

## Pré-requisitos

- Node.js 20 ou superior
- PostgreSQL instalado no Windows (só são usados os programas dele; o projeto cria um servidor próprio, separado)

## Primeira execução

```bash
# 1. Instalar as dependências
npm install

# 2. Criar o arquivo de configuração e definir uma senha própria
cp .env.example .env

# 3. Ligar o banco do projeto (porta 5433, acessível só deste computador)
#    Na primeira vez, cria a pasta .pgdata/ e os bancos gestao_ti, gestao_ti_demo e gestao_ti_test
npm run db:up

# 4. Criar as tabelas e a configuração inicial no banco real
npm run db:migrate
npm run db:seed

# 5. (Opcional) Montar o banco de demonstração com dados fictícios
#    Para usá-lo, defina APP_DATA_MODE=demo no .env
npm run db:demo

# 6. Iniciar a aplicação em modo de desenvolvimento
npm run dev
```

Acesse http://localhost:3000.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Inicia a aplicação em modo de desenvolvimento |
| `npm run build` | Gera a versão de produção (verifica erros) |
| `npm run lint` | Verifica padrões de código |
| `npm run typecheck` | Verifica erros de tipagem |
| `npm test` | Roda os testes automáticos (usa o banco `gestao_ti_test`; o banco precisa estar ligado) |
| `npm run db:up` / `db:down` | Liga / desliga o banco de dados |
| `npm run db:status` | Mostra se o banco está ligado |
| `npm run db:migrate` | Aplica alterações da estrutura do banco (real) |
| `npm run db:seed` | Cadastra a configuração inicial (prioridades com SLA e categorias) no banco real |
| `npm run db:demo` | Recria o banco de **demonstração** com dados fictícios |
| `npm run db:check` | Confere a integridade dos bancos real e de demonstração (somente leitura): reconstrói cada PR e cada impressora (com manutenções) a partir do histórico e compara com o gravado |
| `npm run db:studio` | Abre um visualizador do banco no navegador |

## Bancos de dados

| Banco | Conteúdo |
|---|---|
| `gestao_ti` | Dados **reais** |
| `gestao_ti_demo` | Dados **fictícios** de demonstração, isolados do real |
| `gestao_ti_test` | Usado só pelos testes automáticos (apagado a cada execução) |

> O banco **não liga sozinho** com o Windows. Rode `npm run db:up` antes de trabalhar.
> Os dados ficam em `.pgdata/` (fora do Git). Apagar essa pasta apaga todos os dados locais.

## Primeiros passos no banco real

O banco real começa vazio (sem usuários nem setores). Em **Configurações → Usuários e setores**:

1. cadastre os setores da empresa;
2. cadastre um administrador (ele passa a ser o usuário atual automaticamente);
3. cadastre técnicos e solicitantes.

Enquanto não existir administrador ativo, os cadastros ficam liberados. Depois, só administradores
podem cadastrar ou editar. Nada é excluído: usuários e setores fora de uso são desativados.

### Usuário atual (sem login)

O seletor no canto superior direito define quem está usando o sistema neste navegador. Esse usuário
fica registrado em cada ação (abertura, atribuição, comentários...).

> **Limitação de segurança:** o sistema não tem autenticação. Qualquer pessoa com acesso ao computador
> pode trocar de usuário. A identificação serve para **registrar** quem fez cada ação, não para **proteger**.

## Gerenciamento de PRs

PR = Pedido de Requisição (chamado). Numeração `PR-AAAA-NNNN`, reiniciada a cada ano.

| Tela | O que faz |
|---|---|
| Listagem (`/prs`) | Pesquisa por número, título ou solicitante; filtros por status, situação (atrasado, próximo do vencimento, crítico), prioridade, categoria, responsável, setor, impressora e período; ordenação e paginação. Os filtros ficam no endereço |
| Novo PR (`/prs/novo`) | Abertura com prévia dos prazos e impressora opcional. Solicitantes abrem só em seu nome |
| Detalhes (`/prs/PR-2026-0001`) | Informações, solicitante, atendimento, prazos (SLA), comentários e linha do tempo completa |

**Ações** (na página de detalhes, só para técnicos e administradores): iniciar/retomar atendimento,
marcar como pendente (com motivo), concluir (solução, observações e confirmação), cancelar (com justificativa),
reabrir (até 30 dias após a conclusão), atribuir/trocar/remover responsável, alterar prioridade e editar
título, descrição e categoria. Solicitantes comentam nos próprios PRs.

### Regras dos PRs

- **Status:** Aberto → Em andamento ou Pendente; Em andamento ↔ Pendente; qualquer um dos três →
  Concluído ou Cancelado. Concluído e Cancelado encerram o PR (só comentários continuam).
- **Responsável:** só técnicos e administradores ativos. Iniciar o atendimento sem responsável atribui
  quem está agindo. Concluir exige responsável; durante o atendimento ele não pode ser removido.
- **Prazos:** na abertura, abertura + SLA da prioridade. Ao mudar a prioridade: se ficar **mais urgente**,
  vale o menor entre o prazo atual e "agora + novo SLA" (nunca aumenta); se ficar **menos urgente**,
  abertura + novo SLA. Se a primeira resposta já aconteceu, o prazo dela não muda.
- **Próximo do vencimento:** resta 25% ou menos do prazo total.
- **Reabertura:** só PRs concluídos, até 30 dias, com justificativa. Volta para Em andamento com o mesmo
  responsável e o mesmo prazo.
- **Setor:** registrado na abertura (setor do solicitante naquele momento); não é editável.
- **Alteração simultânea:** se outra pessoa alterar o PR enquanto você preenche um formulário, a gravação
  é recusada e a página mostra a versão atual.

### Registro das ações

Toda ação gera um evento em `pr_eventos`, gravado na mesma transação da alteração (ou tudo é gravado,
ou nada é). É com esse histórico que o Dashboard reconstrói a situação de cada PR em qualquer data.
`npm run db:check` confere que o histórico reconstruído é igual ao que está gravado.

## Gerenciamento de Impressoras

| Tela | O que faz |
|---|---|
| Visão geral (`/impressoras`) | Contagem por situação, impressoras com chamados, quem precisa de atenção (com o motivo) e distribuição por setor, fabricante e modelo |
| Equipamentos (`/impressoras/lista`) | Pesquisa, filtros por setor, fabricante, modelo e status, ordenação e paginação |
| Nova / editar | Identificação, localização e rede. IP e MAC repetidos geram aviso; número de série e patrimônio não se repetem |
| Detalhes (`/impressoras/1`) | Abas Resumo, Suprimentos (toners compatíveis), Chamados (PRs vinculados), Manutenções e Histórico |
| Catálogo (`/impressoras/catalogo`) | Fabricantes, modelos de impressora, modelos de toner e compatibilidade |

### Quem pode fazer o quê

| Perfil | Permissões |
|---|---|
| Administrador | Cadastro e identificação, catálogo, toners e compatibilidade, inativar e reativar, e tudo do técnico |
| Técnico | Status, localização, rede e manutenções; consulta o restante |
| Solicitante | Não acessa o módulo. Só escolhe a impressora ao abrir um PR (vê identificação, setor e local, sem dados de rede) |

Vale a mesma **limitação de segurança** do sistema: sem autenticação, o perfil identifica, mas não protege.

### Regras das impressoras

- **Status:** Ativa, Em manutenção e Indisponível alternam entre si; qualquer um pode virar Inativa. Inativa só
  volta para Ativa. Sair de Ativa, inativar e reativar exigem motivo. Nada é excluído.
- **Histórico:** toda alteração gera um evento em `impressora_eventos`, na mesma transação. O banco recusa
  alterar ou apagar eventos. Correções são novas alterações.
- **Manutenções:** as datas são as do momento do registro. Manutenção encerrada não é alterada. Abrir, concluir
  ou cancelar pode mudar o status da impressora, se marcado.
- **PRs:** um PR tem no máximo uma impressora (opcional). O vínculo passa pelo serviço de PRs e aparece na linha
  do tempo. PR encerrado e impressora inativa não recebem vínculo novo; vínculos antigos permanecem.
- **Toners:** a compatibilidade é definida **por modelo de impressora**. Desfazer desativa o vínculo. Mudanças
  no catálogo e na compatibilidade não têm histórico de eventos. **Não há estoque** (previsto para a Etapa 05).
- **Precisa de atenção:** em manutenção ou indisponível, com PR atrasado ou crítico em atendimento, ou com 3 ou
  mais PRs (não cancelados) abertos nos últimos 90 dias. Inativas não entram.

## Histórico de PRs

Central de consulta do passado operacional, **somente leitura** e restrita à **equipe de TI** (técnicos e
administradores). Tudo vem dos eventos registrados em `pr_eventos`; nada é deduzido do estado atual
nem recalculado (prazos são os gravados em cada alteração).

| Aba | O que faz |
|---|---|
| Consulta (`/historico`) | Qualquer PR, com filtros rápidos (encerrados, concluídos, cancelados, reabertos, várias atribuições), pesquisa sem acentos por número, título ou solicitante, filtros, períodos de abertura e encerramento, ordenação e paginação |
| Detalhe (`/historico/PR-2026-0001`) | Resumo com tempos e resultado, linha do tempo completa, histórico de responsáveis (com motivos e tempo com cada um), prioridades e prazos, comentários e soluções |
| Soluções (`/historico/solucoes`) | Pesquisa de soluções aplicadas anteriormente (inclusive as que não resolveram, nos PRs reabertos). Servem de referência: nada é aplicado automaticamente |
| Recorrentes (`/historico/recorrentes`) | Problemas que se repetem: PRs com títulos semelhantes (60% das palavras em comum, sem acentos e palavras vazias); mesma categoria ou setor não bastam |
| Estatísticas (`/historico/estatisticas`) | Indicadores e gráficos do período e comparação mês, trimestre ou ano (mesmo tempo decorrido) ou dois períodos livres |

- **Exportação:** cada aba e cada PR exportam em **Excel** (planilhas com filtros, datas e números de verdade)
  e **PDF** (para impressão). Limites: 10.000 linhas no Excel e 500 por tabela no PDF, com aviso.
- **Comentários internos** aparecem só para a equipe de TI, inclusive nos arquivos exportados.
- **Mesmas regras do Dashboard** para "concluído no período", tempo de resolução e "no prazo".
- Trocas de responsável e mudanças de prioridade aceitam um **motivo** (opcional), mostrado no histórico.

## Dashboard

Os cards, alertas, atividades e técnicos levam à listagem de PRs já filtrada (ou ao PR). As atividades
também levam ao histórico do PR, e Desempenho e Tempo por categoria têm o atalho "Análise histórica"
(mesmo período, na aba Estatísticas do Histórico).
Para períodos que terminam no passado, os cards de situação não abrem a listagem, porque ela mostra
a situação de hoje.

Tudo é calculado a partir dos PRs registrados no banco; nenhum número é estimado.

| Área | O que mostra |
|---|---|
| Indicadores | PRs registrados, abertos, em andamento, pendentes, concluídos e atrasados, com comparação ao período anterior |
| Desempenho | Primeira resposta e tempo de resolução médios, taxa de conclusão e % dentro do prazo |
| Volume de PRs | Abertos x concluídos por dia, semana ou mês, com dica, totais e tabela |
| Alertas de atraso | PRs atrasados agora, com os de prioridade crítica primeiro |
| Desempenho dos técnicos | Tabela ordenável: atribuídos, concluídos, carteira, atrasados, tempo médio e % no prazo |
| PRs por setor | Participação de cada setor, com comparação |
| Tempo por categoria | Tempo médio de resolução de cada categoria |
| Atividades recentes | Linha do tempo das últimas ações em todos os PRs |
| Impressoras agora | Resumo da situação atual das impressoras (só para a equipe de TI) |

O filtro de período (7, 30 ou 90 dias, este ano ou personalizado) e o agrupamento do gráfico
ficam no endereço da página (ex.: `/dashboard?periodo=90d&agrupar=mes`), então podem ser salvos nos favoritos.

### Regras dos indicadores

- **Horário:** todas as datas seguem o horário de Brasília.
- **Períodos:** "últimos N dias" vai de 00:00 de N−1 dias atrás até agora; "este ano", de 1º de janeiro até agora;
  "personalizado" usa dias inteiros (até 731 dias, sem datas futuras).
- **Comparação:** com o período imediatamente anterior, de mesma duração. Sem PRs antes do período,
  aparece "Sem base de comparação" (nunca um percentual inventado).
- **Registrados e concluídos** contam o que aconteceu *dentro* do período. **Abertos, em andamento,
  pendentes e atrasados** mostram a situação no *fim* do período.
- **Atrasado:** PR em atendimento (aberto, em andamento ou pendente) com o prazo vencido.
- **Prazo (SLA) de resolução:** definido pela prioridade — Crítica 4h, Alta 8h, Média 24h, Baixa 72h
  (valores cadastrados na tabela de prioridades).
- **Primeira resposta:** da abertura até a primeira ação de alguém que não seja o solicitante
  (atribuição, comentário ou mudança de status).
- **Tempo de resolução:** da abertura até a conclusão. **Taxa de conclusão:** dos PRs abertos no período,
  quantos já foram concluídos (cancelados não contam).
- **Tempo corrido:** os tempos incluem noites, fins de semana e feriados. O cálculo em horário útil está
  preparado no código e será ativado quando existir o calendário de expediente.
- **Alertas e atividades** sempre mostram a situação atual, independente do filtro.

### Modo demonstração

Para ver o sistema com dados fictícios: rode `npm run db:demo`, defina `APP_DATA_MODE=demo` no `.env`
e reinicie o `npm run dev`. Uma faixa amarela no topo indica que os dados são fictícios.
Volte para `APP_DATA_MODE=real` para usar os dados reais.

### Banco desligado

Se o banco não estiver ligado, o Dashboard mostra uma orientação em vez dos números.
Rode `npm run db:up` e recarregue a página.
