# Sistema de Gestão de TI

Um painel para o departamento de TI acompanhar chamados, impressoras, toners e acessos. Roda no seu computador,
com banco de dados próprio. Só o [controle das TVs](#tvs-controle-remoto) precisa de internet; o resto não
depende de nenhum serviço de fora para funcionar.

## O que você consegue fazer

| Módulo | Para que serve |
|---|---|
| Dashboard | Ver de relance o volume de chamados, atrasos, desempenho e tempos de atendimento |
| PRs (Pedidos de Requisição) | Abrir, atender e encerrar chamados, com prazos e linha do tempo |
| Histórico | Consultar o que já foi atendido, achar soluções antigas, enxergar problemas repetidos e exportar relatórios |
| Impressoras | Manter o cadastro dos equipamentos, manutenções e chamados de cada um |
| Toners | Controlar modelos, estoque, movimentações e trocas nas impressoras |
| Base de conhecimento | Escrever e consultar artigos de solução (problema, causa, passo a passo), ligados a chamados e impressoras |
| Acessos | Guardar os seus acessos (endereço, usuário e senha cifrada) e ver quando cada senha foi consultada |
| Notificações | Ser avisado de chamado atrasado, toner acabando e manutenção parada |
| TVs | Controlar os painéis exibidos nas TVs: trocar de tela, pausar, recarregar e mudar o tempo de rotação |

Os itens do menu marcados como "Em breve" ainda não existem.

> **Atenção:** o [login](#login) é um só, para o dono do sistema, que é a única conta. O cofre de [Acessos](#acessos-cofre-de-senhas) guarda senhas verdadeiras só no ambiente com a
> chave do cofre, e pede a senha do login de novo a cada vez que uma senha é mostrada.

## Instalação

Os passos abaixo foram escritos para Windows com PowerShell. Reserve uns 15 minutos na primeira vez.

### 1. Instale os programas necessários

| Programa | Versão | Instalação pelo terminal |
|---|---|---|
| Git | recente | `winget install Git.Git` |
| Node.js | 20.19+, 22.12+ ou 24+ | `winget install OpenJS.NodeJS.LTS` |
| PostgreSQL | testado com a 18 | `winget install PostgreSQL.PostgreSQL.18` |

Você também pode baixar os instaladores nos sites oficiais. Depois de instalar, **feche e abra o
terminal** e confira:

```powershell
node --version
```

O projeto usa apenas os programas do PostgreSQL. Ele cria um servidor separado, na porta 5433, com os
dados dentro da própria pasta, sem mexer em outro banco que você já tenha.

### 2. Baixe o projeto

```powershell
git clone https://github.com/Haikoo1/dashboard_ti.git
```

```powershell
cd dashboard_ti
```

### 3. Crie o arquivo de configuração

Faça isso **antes** de instalar as dependências. Sem o arquivo `.env`, o `npm install` falha com
`Cannot resolve environment variable: DATABASE_URL`.

```powershell
Copy-Item .env.example .env
```

```powershell
notepad .env
```

Troque `troque_esta_senha` por uma senha sua nos **quatro lugares** em que ela aparece
(`POSTGRES_PASSWORD` e os três endereços de banco). Use letras e números: símbolos como `@`, `#` ou `/`
quebram o endereço.

Escolha a senha agora. O banco grava a senha na criação, e mudar o `.env` depois não a altera.

### 4. Instale as dependências

```powershell
npm install
```

### 5. Ligue o banco e crie as tabelas

```powershell
npm run db:up
```

```powershell
npx prisma migrate deploy
```

```powershell
npm run db:seed
```

O primeiro comando cria a pasta `.pgdata/` e três bancos. O segundo cria as tabelas no banco real. O
terceiro cadastra as prioridades (com seus prazos) e as categorias.

### 6. Abra o sistema

```powershell
npm run dev
```

Acesse http://localhost:3000. Para encerrar, aperte `Ctrl+C` no terminal.

## Primeiro acesso

Configure o [login](#login) e entre. A sua conta é criada sozinha no primeiro acesso, com o nome de usuário
do login. Depois, em **Configurações**, cadastre os setores da empresa. O sistema não exclui setores: você os
desativa.

## Login

O sistema tem um login único, para o dono. Para ligar, rode o comando abaixo, escolha um usuário e uma
senha de pelo menos 12 caracteres:

```powershell
npm run login:senha
```

Cole no `.env` as três linhas que aparecerem (`LOGIN_USUARIO`, `LOGIN_SENHA_HASH` e `SESSAO_SEGREDO`) e
reinicie o sistema. A senha não é gravada em lugar nenhum, só um resumo dela.

- Sem essas linhas o sistema **não abre**, nem no seu computador nem numa hospedagem.
- A sessão dura oito horas. Para sair, use **Sair do sistema** no menu do usuário, no canto superior direito.
- Esqueceu a senha? Rode o comando de novo e troque as três linhas. Quem estava conectado cai.
- Depois de cinco senhas erradas, o endereço fica bloqueado por 15 minutos. Na Vercel esse bloqueio é parcial
  (a contagem se perde quando o servidor reinicia): crie também regras de limite no
  **Firewall** do projeto, para `POST` em `/login` e para `POST` em `/acessos/*` (a confirmação da senha ao
  mostrar uma senha do cofre usa o mesmo freio, mas ele também é parcial).

## Hospedagem na Vercel

A Vercel não alcança o banco do seu computador: crie um PostgreSQL na internet (o [Neon](https://neon.tech),
por exemplo). O Neon mostra dois endereços do mesmo banco:

| Endereço | Como reconhecer | Onde usar |
| --- | --- | --- |
| direto | sem `-pooler` no nome | no seu computador, para criar e atualizar as tabelas |
| com pool | com `-pooler` no nome | na Vercel, em `DATABASE_URL` |

Crie as tabelas, uma vez, com o endereço **direto**:

```powershell
& {
  $env:DATABASE_URL = Read-Host "Cole o endereço direto do banco na internet"
  if (-not $env:DATABASE_URL) { return }
  try {
    npx prisma migrate deploy
    if ($LASTEXITCODE -eq 0) { npm run db:seed }
  } finally {
    Remove-Item Env:DATABASE_URL
  }
}
```

O comando pergunta o endereço (assim a senha não fica no histórico do terminal) e o esquece no final,
mesmo se algo falhar. Se o endereço terminar com `sslmode=require`, pode trocar por `sslmode=verify-full`
para evitar um aviso nos registros.

Ao importar o repositório na Vercel, cadastre estas variáveis **antes do primeiro deploy** (sem
`DATABASE_URL` a instalação falha):

- `DATABASE_URL`: o endereço **com pool**;
- `LOGIN_USUARIO`, `LOGIN_SENHA_HASH` e `SESSAO_SEGREDO`: gere um login próprio para a hospedagem, com uma
  senha que você não use em outro lugar.

Marque essas variáveis só para **Production**, para que um teste em outro branch não grave no seu banco. Se
quiser testar um Preview, crie um branch separado no Neon e use o endereço dele em Preview. Uma variável
alterada em **Settings → Environment Variables** só vale depois de um novo deploy (**Redeploy**).

Escolha a mesma região para o banco e para as funções da Vercel (por exemplo, São Paulo no Neon e `gru1` na
Vercel). Regiões distantes deixam as páginas lentas.

Quando uma atualização do sistema trouxer tabelas novas, faça um backup, rode o comando das tabelas e só
**depois** envie o código ao GitHub: o envio para a `main` publica na hora. A Vercel nunca altera o banco
sozinha.

## Quer só conhecer? Use a demonstração

A demonstração enche um banco separado com dados fictícios: milhares de chamados, impressoras e
quase um ano de movimentação de toners.

```powershell
npm run db:demo
```

Abra o `.env`, mude para `APP_DATA_MODE=demo` e reinicie o `npm run dev`. Uma faixa amarela no topo
avisa que os dados são fictícios. Para voltar aos seus dados, use `APP_DATA_MODE=real`.

Rodar `npm run db:demo` de novo apaga o que você fez na demonstração e gera tudo outra vez.

Para a demonstração do cofre ter senhas (inventadas), crie uma chave antes de rodar o `db:demo`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cole o resultado no `.env`, em `ACESSOS_CHAVE_DEMO=`. Sem a chave, os acessos fictícios são criados sem senha.

## No dia a dia

O banco não liga sozinho com o Windows. Dentro da pasta do projeto:

```powershell
npm run db:up
```

```powershell
npm run dev
```

Quando terminar:

```powershell
npm run db:down
```

Para um uso mais rápido, sem o modo de desenvolvimento, configure o [login](#login), gere a versão
final uma vez e inicie com `npm start`:

```powershell
npm run build
```

```powershell
npm start
```

## Backup e atualização

Seus dados ficam em `.pgdata/`, fora do Git. **Apagar essa pasta apaga tudo.** Com o banco ligado, faça
uma cópia assim (o comando pede a senha do `.env`; ajuste o `18` se a sua versão for outra):

```powershell
New-Item -ItemType Directory -Force backups
```

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -h localhost -p 5433 -U gestao_ti -Fc -f backups\gestao_ti.dump gestao_ti
```

Se você usar a chave do cofre (`ACESSOS_CHAVE`), guarde uma cópia dela **separada** do backup,
por exemplo num gerenciador de senhas. O backup do banco só tem as senhas cifradas: sem a chave, ninguém
as recupera.

Para atualizar o sistema, faça o backup, encerre o `npm run dev` e rode:

```powershell
git pull
```

```powershell
npm install
```

```powershell
npm run db:up
```

```powershell
npx prisma migrate deploy
```

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| `Cannot resolve environment variable: DATABASE_URL` | Falta o arquivo `.env`. Volte ao passo 3 |
| `PostgreSQL não encontrado` | Instale o PostgreSQL, ou aponte a pasta `bin` dele em `PG_BIN` no `.env` |
| O PowerShell diz que a execução de scripts está desabilitada | Use `npm.cmd` e `npx.cmd` no lugar de `npm` e `npx` |
| Senha recusada pelo banco | A senha do `.env` difere da usada na criação. Volte à anterior |
| Porta 5433 ocupada | Antes do primeiro `db:up`, troque a porta em `POSTGRES_PORT` e nos três endereços |
| Porta 3000 ocupada | O Next.js oferece outra porta: use o endereço que ele mostrar no terminal |
| A tela pede para ligar o banco | Rode `npm run db:up` e recarregue a página |
| `Não foi possível abrir a senha guardada` | A chave do cofre no `.env` mudou ou sumiu. Recoloque a chave usada quando a senha foi guardada |

Se o banco não ligar, o motivo costuma estar em `.pgdata/server.log`.

## Como cada módulo funciona

### Quem usa o sistema

O sistema é de uma pessoa só: o dono, que entra pelo [login](#login). Não existe cadastro de usuários,
convite, perfis nem permissões, e o login não aceita nenhuma outra conta. Quem pede um chamado
(o solicitante) não entra no sistema: você digita o nome dele ao abrir o chamado.

### PRs (chamados)

Cada chamado recebe um número no formato `PR-AAAA-NNNN`, que recomeça a cada ano.

| Tela | O que você faz nela |
|---|---|
| Listagem (`/prs`) | Pesquisar, filtrar e ordenar. Os filtros ficam no endereço, então dá para salvar nos favoritos |
| Novo PR (`/prs/novo`) | Abrir um chamado vendo os prazos antes de salvar |
| Detalhes (`/prs/PR-2026-0001`) | Atender, comentar e acompanhar a linha do tempo |

- **Status:** Aberto, Em andamento e Pendente são os chamados em atendimento. Concluído e Cancelado
  encerram o chamado, que a partir daí aceita só comentários.
- **Responsável:** sempre você. Ao iniciar, pausar ou concluir um chamado, ele passa a ser seu.
- **Solicitante:** o nome digitado na abertura. Ele não tem conta.
- **Expediente:** os prazos andam só de segunda a sexta, das 7h às 15h (horário de Cuiabá). Sábado, domingo e feriados nacionais
  (inclui Sexta-feira Santa) não contam; chamado aberto fora do expediente começa a contar na próxima abertura. As horas da
  prioridade são horas de expediente: 24h = 3 dias úteis. Feriado local entra em `EXTRA_NON_WORKING_DATES` (`src/lib/business-hours.ts`).
  Para refazer os prazos dos chamados em atendimento: `npm run prazos:recalcular` (simula) e `-- --aplicar` (grava).
- **Prazos:** contam da abertura, conforme a prioridade. Se a prioridade ficar mais urgente, o prazo
  nunca aumenta. Se ficar menos urgente, vale abertura mais o novo prazo. A primeira resposta já dada não muda.
- **Próximo do vencimento:** resta 25% ou menos do prazo.
- **Reabertura:** só chamados concluídos há até 30 dias, com justificativa.
- **Setor:** o escolhido na abertura. Ele não muda depois.
- **Edição ao mesmo tempo:** se alguém alterar o chamado enquanto você preenche um formulário, o sistema
  recusa a gravação e mostra a versão atual.
- **Registro:** cada ação vira um evento, gravado junto com a alteração. O Dashboard usa esses eventos
  para reconstruir a situação em qualquer data.

### Dashboard

Os cartões, alertas e atividades levam à listagem já filtrada. Você escolhe o período (7, 30
ou 90 dias, este ano ou personalizado), e a escolha fica no endereço (`/dashboard?periodo=90d&agrupar=mes`).

- Todas as datas seguem o horário de Cuiabá (UTC−4).
- Registrados e concluídos contam o que aconteceu dentro do período. Abertos, em andamento, pendentes e
  atrasados mostram a situação no fim dele. Para períodos passados, esses cartões não abrem a listagem.
- A comparação usa o período anterior de mesma duração. Sem dados antes, aparece "Sem base de comparação".
- Prazos de resolução cadastrados: Crítica 4h, Alta 8h, Média 24h, Baixa 72h.
- A primeira resposta é a sua primeira ação no chamado (assumir, comentar ou mudar o status).
- Os tempos contam noites, fins de semana e feriados.
- Alertas e atividades mostram sempre o agora, qualquer que seja o filtro.

### Histórico

Consulta do que já aconteceu, somente leitura.

| Aba | O que você encontra |
|---|---|
| Consulta (`/historico`) | Qualquer chamado, com filtros rápidos e pesquisa sem depender de acentos |
| Detalhe (`/historico/PR-2026-0001`) | Tempos, linha do tempo, prioridades, comentários e soluções |
| Soluções (`/historico/solucoes`) | O que já foi tentado, inclusive soluções que não resolveram |
| Recorrentes (`/historico/recorrentes`) | Chamados com títulos parecidos, que indicam problema repetido |
| Estatísticas (`/historico/estatisticas`) | Indicadores, gráficos e comparação entre períodos |

Cada aba e cada chamado exportam para **Excel** e **PDF** (até 10.000 linhas no Excel e 500 por tabela
no PDF, com aviso). Os comentários internos também vão para os arquivos.

### Impressoras

| Tela | O que você faz nela |
|---|---|
| Visão geral (`/impressoras`) | Ver situação, chamados e quem precisa de atenção, com o motivo |
| Equipamentos (`/impressoras/lista`) | Pesquisar e filtrar. IP e MAC repetidos geram aviso. Série e patrimônio não se repetem |
| Detalhes (`/impressoras/1`) | Resumo, suprimentos, chamados, manutenções e histórico |
| Catálogo (`/impressoras/catalogo`) | Fabricantes, modelos e compatibilidade com toners |

- Os status Ativa, Em manutenção e Indisponível alternam entre si. Uma impressora inativa só volta para
  Ativa. Sair de Ativa, inativar e reativar pedem motivo.
- Ninguém apaga impressoras nem eventos. Para corrigir, registre uma nova alteração.
- Manutenção encerrada não muda mais.
- Cada chamado aceita no máximo uma impressora. Chamado encerrado e impressora inativa não recebem
  vínculo novo.
- Precisam de atenção as impressoras em manutenção ou indisponíveis, com chamado atrasado ou crítico, ou
  com 3 ou mais chamados nos últimos 90 dias.

**Excluir:** impressoras, toners, modelos e fabricantes têm o botão de excluir. Modelo ou fabricante nunca usado é apagado; o resto some das telas e o histórico continua. Não dá para desfazer pela tela, e o nome, a série e o patrimônio de um item excluído não podem ser reusados.

### Toners

Vale para toners e outros suprimentos (cartuchos de tinta, cilindros, unidades de imagem, kits).

| Tela | O que você faz nela |
|---|---|
| Visão geral (`/toners`) | Ver alertas, saldos e para onde foi o consumo |
| Modelos (`/toners/modelos`) | Cadastrar suprimentos, dizer em quais impressoras servem e ver o histórico de cada um |
| Estoque (`/toners/estoque`) | Ver saldo, mínimo, local e situação, e informar o saldo inicial |
| Movimentações (`/toners/movimentacoes`) | Registrar entradas, saídas, ajustes, devoluções e descartes, com filtros e pesquisa |
| Instalações (`/toners/instalacoes`) | Registrar instalação ou troca em uma impressora |

**Para começar:** cadastre o suprimento, marque os modelos de impressora compatíveis, defina o estoque
mínimo e informe o saldo inicial. A partir daí o saldo muda com cada movimentação.

**Quem faz o quê:** o administrador cadastra, define compatibilidade e mínimo, informa o saldo inicial,
ajusta pela contagem, estorna e anula. Você registra entradas, instalações, transferências,
devoluções e descartes.

#### Estoque e movimentações

- Cada modelo tem um estoque, com o local escrito em texto. Mandar para outro lugar é uma transferência,
  que sai do estoque com o destino anotado.
- O saldo muda apenas por movimentação e nunca fica negativo. Ninguém apaga movimentações.
- No ajuste de inventário você informa a quantidade contada, e o sistema calcula a diferença.
- Para corrigir um erro, o administrador estorna a movimentação ou anula a instalação.
- Ajuste, devolução, descarte, transferência, estorno e as opções "outra" pedem justificativa.
- Modelo inativo não recebe compra nem reposição, mas pode ser usado até zerar.
- A situação é calculada: Inativo, Sem estoque, Estoque baixo (saldo igual ou menor que o mínimo) ou
  Disponível.

#### Instalações e chamados

- A instalação aceita suprimento compatível com o modelo da impressora. Impressora inativa não recebe.
- A data pode voltar até 30 dias e nunca fica no futuro.
- Na troca, o item retirado vai para descarte ou volta ao estoque (só se estiver inteiro e aproveitável).
- Você pode ligar a instalação a um chamado em atendimento. Se o chamado tem impressora, precisa ser a
  mesma. O chamado e o histórico mostram os suprimentos usados, sem alterar o chamado.
- A página da impressora mostra o saldo dos compatíveis, as trocas, o consumo dos últimos 12 meses e o
  intervalo médio entre trocas.

#### Consumo e alertas

Consumo é o que foi instalado, menos o que voltou ao estoque. Instalação anulada não conta, e
transferência, descarte, ajuste e devolução ao fornecedor aparecem separados. Sem contador de páginas, o
sistema mostra o rendimento estimado pelo fabricante e o intervalo entre trocas.

| Alerta | Quando aparece |
|---|---|
| Sem estoque | Modelo ativo com saldo zero |
| Abaixo do mínimo | Modelo ativo com saldo igual ou menor que o mínimo |
| Inativo em uso | Modelo inativo ainda compatível ou instalado |
| Consumo elevado | Últimos 30 dias acima de 1,5 vez a média dos 90 anteriores, com 3 unidades ou mais, se já havia registro antes |
| Movimentação frequente | 10 ou mais movimentações em 30 dias |

Os alertas aparecem na tela. "Sem estoque" e "Abaixo do mínimo" também viram
[notificações](#notificações). O sistema não envia e-mail nem mensagens, e não faz compras nem cadastra
fornecedores.

### Base de conhecimento

Artigos de solução escritos por você, com categoria, tipo e tags, que também aparecem nos chamados e nas
impressoras relacionados.

- **Status:** Rascunho, Publicado e Arquivado. Arquivar não apaga, e o artigo arquivado volta como rascunho.
- **Versões:** cada edição guarda uma versão; dá para ver o histórico e restaurar uma antiga (cria uma versão nova).
- Não há fila de revisão, sugestões nem avaliações: o sistema tem um só autor.

### Acessos (cofre de senhas)

Cada acesso tem nome, categoria, endereço, usuário, descrição, observações e, se for o caso, uma senha.

> **Senhas no banco real.** Só funcionam com três proteções juntas: (1) a chave `ACESSOS_CHAVE` cadastrada
> **só em Production** na Vercel, com uma cópia fora dela; (2) sessão de login válida (8 horas); (3) a senha do
> login digitada de novo a cada vez que uma senha é mostrada ou copiada (5 erros bloqueiam por 15 minutos).
> Sem a chave, o cofre fica fechado. Na demonstração, use só dados inventados.

Só o dono, já logado, mexe no cofre: cadastra, edita, arquiva, guarda, troca e apaga senhas, e vê o histórico.

Como a senha é protegida:

- ela é cifrada (AES-256-GCM) antes de ir para o banco, com uma chave que fica só nas variáveis de ambiente de Production da Vercel (e numa cópia sua, fora dela);
- não vem junto com a página: só aparece quando alguém clica em **Mostrar** ou **Copiar**, e some da tela
  em 30 segundos;
- cada senha mostrada e cada alteração fica registrada com quem fez e quando, num histórico que o sistema
  não deixa editar. Aberturas repetidas em menos de 30 segundos contam uma vez, e a cópia é registrada a
  partir do aviso do navegador;
- há um limite por pessoa de 10 revelações e 20 cópias por minuto.

O que isso **não** protege:

- quem tem acesso ao painel da Vercel e ao banco ao mesmo tempo consegue decifrar as senhas;
- o navegador pode preencher sozinho a senha do login no campo de confirmação: com o navegador
  destravado e a sessão aberta, essa confirmação não protege;
- só a senha é cifrada. Nome, endereço, usuário, descrição e observações ficam em texto aberto: não
  escreva segredo nesses campos;
- uma senha copiada fica na área de transferência do Windows, e no histórico dela (Win+V) se ele estiver
  ligado.

Um acesso não é excluído: é arquivado. A senha guardada pode ser apagada.

**Chave do cofre.** Cada ambiente usa a sua: `ACESSOS_CHAVE` (real), `ACESSOS_CHAVE_DEMO` (demonstração) e
`ACESSOS_CHAVE_TESTE` (testes). Nunca repita a mesma, nunca coloque no Git nem no banco, e guarde uma
cópia fora deste computador. **Perder a chave é perder as senhas.** Para trocar, coloque a chave nova na
variável e a antiga em `ACESSOS_CHAVE_ANTERIORES` (nos outros ambientes, `ACESSOS_CHAVE_DEMO_ANTERIORES` e
`ACESSOS_CHAVE_TESTE_ANTERIORES`). As senhas antigas continuam abrindo com a chave antiga até serem salvas
de novo, uma por uma. O `npm run db:check` mostra quantas chaves estão em uso: só apague a antiga quando
aparecer 1.

### Notificações

O sino no topo mostra quantos avisos ainda não foram lidos. Os avisos aparecem só dentro do sistema: nada
é enviado por e-mail ou mensagem.

| Aviso | Quando aparece |
|---|---|
| PR atrasado | Um chamado em aberto passa do prazo |
| Toner sem estoque | O saldo de um modelo ativo chega a zero |
| Toner baixo | O saldo de um modelo ativo fica igual ou menor que o mínimo |
| Manutenção parada | Uma manutenção fica aberta há mais de 7 dias |

Quando o problema é resolvido, o aviso sai das **Abertas** e vai para o **Histórico**. Em **Preferências**
dá para desligar um tipo de aviso: ele só fica escondido, e volta como estava se você religar. Com o
sistema aberto, o número do sino se atualiza a cada 2 minutos.

### TVs (controle remoto)

O menu **TVs** controla os painéis que aparecem nas TVs, sem abrir outra aba. As TVs continuam rodando o
arquivo de exibição (`index.html` do projeto de exibição), que é separado e não faz parte deste sistema:
abra-o em cada TV com o modo dela (`?mode=tv1_2tvs`, `?mode=tv2_2tvs` ou, com três TVs, `?mode=tv3`; há
também `tv1` e `tv2` para uma tela fixa).

- Em cada cartão: a tela no ar, o tempo até a próxima troca, os botões das seis telas (com Rankings), **Pausar**,
  **Retomar** e **Recarregar**.
- Em **Todas as TVs**: pausar, retomar, recarregar e o tempo de rotação (de 10 segundos a 10 minutos).
- A caixa **3 TVs** mostra o cartão da TV do centro. A escolha fica guardada no navegador.
- **Aguardando…**: a TV ainda não falou. **Sem sinal**: está há mais de 10 segundos sem falar.
  **Desconhecido**: quem perdeu a conexão foi o controle, e não a TV.

O controle e as TVs conversam pela internet, por um servidor público de mensagens (MQTT,
`broker.hivemq.com`, portas 8000 e 8884). Não precisam estar na mesma rede, mas os dois precisam de
internet e as portas não podem estar bloqueadas. O controle reconecta sozinho; a TV não: se a internet dela
cair, recarregue a página na TV.

> **Atenção:** esse servidor de mensagens não tem senha. Quem descobrir o nome do canal consegue comandar as
> TVs ou enviar um status falso, mesmo sem entrar no sistema. Não coloque nada sigiloso nessas mensagens.
> Para fechar essa porta é preciso um servidor com senha e uma mudança no arquivo das TVs.

## Para quem vai mexer no código

**Controle das TVs:** nunca teste clicando com os canais reais, porque as TVs obedecem. Defina um canal
próprio antes de iniciar ou compilar, e use o mesmo nome numa cópia do arquivo das TVs:

```powershell
$env:NEXT_PUBLIC_TVS_TOPIC_PREFIX = "teste_tvs_meu_computador"
```

A variável é lida na compilação. Ausente, valem os canais reais; vazia ou inválida, o controle não inicia.
Não a cadastre na Vercel.

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Prisma 7, PostgreSQL, Recharts, exceljs e
@react-pdf/renderer.

| Pasta | Conteúdo |
|---|---|
| `src/app/` | Páginas e rotas |
| `src/modules/` | Um diretório por módulo, com regras, consultas, serviços e componentes |
| `prisma/` | Estrutura do banco, migrações e dados de demonstração |
| `scripts/` | Controle do banco local, demonstração e conferência de integridade |
| `tests/` | Testes de integração |

| Comando | O que faz |
|---|---|
| `npm run dev` | Inicia em modo de desenvolvimento |
| `npm run build` / `npm start` | Gera e inicia a versão final (exige o login configurado, também no `npm run dev`) |
| `npm run login:senha` | Gera as três linhas do login |
| `npm run lint` | Confere o padrão do código |
| `npm run typecheck` | Confere os tipos (rode depois do `build` em uma cópia nova) |
| `npm test` | Roda os testes no banco `gestao_ti_test`, que é apagado a cada execução |
| `npm run db:up` / `db:down` / `db:status` | Liga, desliga e mostra o estado do banco |
| `npm run db:migrate` | Cria e aplica migrações durante o desenvolvimento |
| `npm run db:seed` | Cadastra prioridades e categorias |
| `npm run db:demo` | Recria o banco de demonstração |
| `npm run db:check` | Compara histórico e dados gravados nos bancos real e de demonstração, sem alterar nada |
| `npm run db:studio` | Abre um visualizador do banco no navegador |

| Banco | Para que serve |
|---|---|
| `gestao_ti` | Seus dados |
| `gestao_ti_demo` | Dados fictícios |
| `gestao_ti_test` | Testes automáticos |
