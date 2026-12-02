# Assistente do tenant (Copiloto) — design

Data: 2026-12-01
Status: aprovado em 2026-12-01; a implementação começa pela fase 1.

## Intenção

O Orbit já tem quatro assistentes presos a uma entidade: cliente, projeto, lead
e ticket. Eles respondem bem "o que está acontecendo com este registro", mas não
acompanham a operação do tenant, não cruzam entidades, não lembram de nada entre
sessões e não iniciam trabalho.

Este design descreve o **assistente do tenant**: um copiloto que

1. **acompanha** o que está acontecendo (briefing proativo);
2. **age** com confirmação e, depois, com autonomia limitada;
3. **lembra** do tenant e do usuário por meio de memória revisável.

A implementação é faseada. A fase 1 é o cartão **Hoje**, somente leitura. As
fases 2 e 3 só começam depois que a fase anterior provar uso.

Por que agora: o produto já tem os dados (tarefas, faturas, contratos, leads,
tickets, horas), os gatilhos (cron de lembretes e notificações), a auditoria
(`activity_log`) e a infraestrutura de IA (AI SDK + OpenRouter com ZDR). O custo
incremental da fase 1 é baixo e o valor é fácil de medir.

## O que "aprender" significa

Não é fine-tuning. Treinar um modelo por tenant seria caro, opaco, difícil de
isolar e não traria o ganho que a expressão sugere. Aprendizado aqui é a soma de
três coisas:

- **memória explícita** — preferências, regras e fatos do tenant e do usuário;
- **memória episódica** — resumos de conversas, decisões e resultados;
- **feedback** — aceite, recusa e clique nas sugestões, usados para priorizar e
  propor melhor.

Tudo é revisável, tem origem e escopo, e pode ser editado ou apagado. Nenhum
dado de um tenant é usado para treinar ou melhorar outro.

## Objetivos

### Fase 1 — Hoje (proativa, somente leitura)

- Cartão "Hoje" no dashboard, por usuário, com no máximo 5 itens priorizados.
- Sinais vêm de queries determinísticas; a IA só ordena, explica e sugere o
  próximo passo.
- Cache diário por usuário; fallback determinístico quando a IA estiver
  desligada ou falhar.
- Nenhuma escrita em tabela de negócio, nenhuma notificação e nenhum chat.

### Fase 2 — Copiloto (chat + memória + ações confirmadas)

- Página `/app/assistente` com histórico persistido por thread.
- Ferramentas de leitura em todo o tenant, sempre sob RLS e com limite de
  linhas.
- Ações sempre com cartão de confirmação, reutilizando o padrão de
  `proposeTask` e `draftEmail`.
- Memória de tenant, de usuário e episódica, com painel de revisão.
- Feedback de aceite/recusa alimentando a memória e a priorização.

### Fase 3 — Rotinas e autonomia graduada

- Rotinas por tenant com horário, instrução e ações permitidas.
- Caixa de aprovações para o que exige humano.
- Ações de baixo risco podem executar sozinhas, com limite diário, orçamento,
  auditoria e kill switch.
- Nunca: enviar e-mail, excluir dados, alterar cobrança ou assinar contrato sem
  aprovação explícita.

## Não-objetivos

- Substituir as telas do CRM ou os assistentes de entidade existentes.
- Assistente para usuários do portal do cliente (`contacts.user_id`).
- Fine-tuning ou treino por tenant.
- Canais externos (Slack, WhatsApp, e-mail) nesta versão.
- Autonomia nível 3 (rotinas totalmente livres) neste design.
- Embeddings/pgvector na v1; busca textual primeiro, embeddings só se a
  recuperação decepcionar.
- Cobrança de IA por plano na v1; primeiro medir uso e custo.
- Substituir o eve. O eve só entraria se o produto precisasse de um serviço
  durável e multicanal separado (fora deste escopo).

## Anti-objetivos

Seria falha mesmo funcionando:

- vazar dados entre tenants ou entre usuários sem permissão;
- usar o service role no caminho de leitura do usuário;
- memória invisível, não editável ou sem origem;
- ação autônoma sem auditoria, limite ou kill switch;
- inventar dados, números ou URLs — toda saída factual vem de query;
- aumentar custo sem limite por tenant;
- criar notificação em excesso e treinar o usuário a ignorar o assistente.

## Restrições do projeto

- Next.js 15 (App Router), React 19, Supabase (Postgres, Auth, Storage, RLS),
  deploy na Vercel.
- Server actions e rotas revalidam usuário, membership e tenant a cada chamada.
  Nunca confiar em IDs vindos do cliente.
- Toda chamada de IA passa por `getChatModel()` em `src/server/ai/model.ts`, que
  força provedores sem retenção (`data_collection: "deny"`, `zdr: true`).
- `OPENROUTER_API_KEY` é opcional; sem ela, a IA fica desligada e a UI mostra
  "Assistente indisponível".
- Erros de banco passam por `dbError()`; erros de IA viram mensagem genérica em
  português, com detalhe só no log.
- CI: format, lint, typecheck, unit e build precisam passar; o `test:rls` roda
  contra um Supabase local.
- Previews da Vercel usam o banco de produção; testar com um tenant de preview.
- O produto ainda está antes do primeiro cliente pagante: priorizar baixo risco
  e reversibilidade.
- Idioma: português do Brasil.

## Abordagens consideradas

|                   | Abordagem                                                                 | Prós                                                              | Contras                                                                  |
| ----------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A                 | Radar diário: cron gera um resumo e entrega no dashboard.                 | Baixo custo e risco; prova valor rápido; usa cron e notificações. | Não conversa, não lembra e não age.                                      |
| **B (escolhida)** | Copiloto do tenant: Hoje + chat global + memória + ações confirmadas.     | Evolução natural dos assistentes existentes; reaproveita o stack. | Precisa de tabelas, retrieval, política de custo e disciplina de escopo. |
| C                 | Agente durável e autônomo em serviço separado (eve/Workflow), multicanal. | "Funcionário digital" de verdade; roda sem alguém abrir o app.    | Duplica auth/tenant, adiciona operação, observabilidade e custo alto.    |

O dono escolheu **B**. A fase 1 é a abordagem A usada como primeiro entregável
de B; a fase 3 é o começo do caminho C, dentro do app e com limites.

## Decisões

### Arquitetura geral

- Tudo dentro do app Next.js, sem serviço separado. O eve fica fora desta
  versão.
- Reaproveitar `handleAssistantRequest`, as ferramentas com RLS e os cartões de
  confirmação em `src/server/ai/assistant/` e
  `src/components/app/assistant/`.
- As três fases são projetos separados. Esta spec detalha a fase 1 e fixa as
  bases das fases 2 e 3; cada fase seguinte ganha sua própria spec e seu plano
  antes de ser implementada.
- Dois níveis de ligamento: a env `ASSISTANT_TENANT_ENABLED` é o kill switch
  global do deployment; `assistant_settings.enabled` é o ligamento por tenant.
  O recurso só existe quando os dois estão ligados. Owner e admin ligam e
  desligam o próprio tenant (Configurações → Assistente); o super-admin também
  pode, por `/plataforma` ou SQL. Membro comum não altera. Desligado, o cartão
  não aparece e as rotas respondem 404/503.

### Fase 1 — Hoje

#### Superfície

- Card "Hoje" no dashboard (`src/app/app/page.tsx`), logo abaixo dos StatCards e
  acima do `NextStepsCard`.
- Sem página nova, sem notificação, sem e-mail e sem chat nesta fase.
- O card tem um resumo curto, até 5 itens e um link "Ver todos" que leva para a
  lista correspondente. Cada item tem um link canônico para a tela do registro.

Esboço:

```text
Hoje
3 coisas pedem atenção antes de sexta.

• Fatura INV-104 vence hoje — R$ 4.200 — [Abrir] [Dispensar]
• Projeto Site ABC com prazo em 2 dias e 4 tarefas abertas — [Abrir] [Dispensar]
• Lead Padaria Central sem próximo passo há 6 dias — [Abrir] [Dispensar]
```

#### Sinais (determinísticos)

A coleta usa o client SSR do usuário, então a RLS já limita o tenant. O filtro de
papel é regra de produto, não de segurança. No máximo 12 sinais brutos; a IA
recebe todos e escolhe até 5.

| Sinal               | Filtro                                                                                                              | Quem vê                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Tarefas             | `assignee_id = user`, `status != 5`, `due_date <= hoje + 7` (atrasadas primeiro)                                    | todos                               |
| Projetos            | `deadline <= hoje + 7` ou atrasado, `status` não concluído; priorizar projetos em que o usuário é `project_members` | todos                               |
| Faturas             | status em aberto/parcial, `due_date <= hoje + 7`                                                                    | owner/admin                         |
| Contratos           | vigência termina em até 30 dias                                                                                     | owner/admin                         |
| Leads               | `lead_activities.next_step_at <= hoje + 1` e `next_step_done_at is null`; ou lead parado há mais de 7 dias          | owner/admin ou `assignee_id = user` |
| Tickets             | status aberto e `updated_at` antigo (limiar a definir)                                                              | owner/admin ou `assignee_id = user` |
| Horas não faturadas | `billable = true`, `billed = false`                                                                                 | owner/admin                         |

O builder confirma os nomes exatos dos campos e dos status em
`src/lib/constants.ts`. Se um sinal for caro ou ambíguo, ele fica fora da v1.

Cada sinal carrega:

```ts
type TodaySignal = {
  id: string // estável, ex.: "task:<uuid>"
  kind: "task" | "project" | "invoice" | "contract" | "lead" | "ticket" | "time"
  title: string
  facts: string[] // texto já formatado a partir do banco
  severity: number // ordenação determinística
  url: string // caminho interno canônico
}
```

#### Geração e cache

Rota `POST /api/ai/hoje`:

1. valida usuário, membership ativa, env global e `assistant_settings.enabled`;
2. rejeita corpo grande e requisição inválida; o corpo aceita
   `{ regenerate?: boolean }`;
3. lê o cache do dia em `assistant_briefings`
   (`tenant_id`, `user_id`, `briefing_date`); se existir e `regenerate` não for
   `true`, devolve sem consumir cota;
4. se o cache for `source = "fallback"` e a IA estiver configurada e o fallback
   tiver mais de 15 minutos, trata como stale e tenta gerar de novo;
5. aplica o rate limit de geração (5 gerações/dia/usuário, falha fechado). Cache
   hit não consome; regeneração consome;
6. coleta os sinais com o client SSR e monta o JSON;
7. chama `generateText` com `output: Output.object({ schema })` e um schema Zod
   que só permite referenciar `signalId` existente, escrever `why` e `nextStep`
   e devolver um `summary`;
8. aplica a guarda de números (abaixo) e o servidor ignora qualquer URL vinda do
   modelo: usa a URL canônica do sinal; item com `signalId` desconhecido é
   descartado;
9. grava ou atualiza o briefing com `source = "ai"`, `model`, `input_tokens`,
   `output_tokens` e `generated_at`;
10. se a IA falhar ou estiver desligada e ainda não houver briefing de IA no dia,
    grava `source = "fallback"` e devolve o fallback; se já houver um briefing de
    IA, mantém o existente (uma regeneração que falha não derruba o card);
11. devolve o briefing, filtrando os itens dispensados no dia.

O dashboard lê o cache no server component. Se não houver, renderiza o fallback
determinístico e um client component chama a rota para gerar e atualizar o card.
Assim o dashboard não fica preso esperando a IA.

Se a geração falhar ou o modelo devolver algo inválido, o card mostra o fallback
determinístico (os 5 sinais de maior severidade, com texto genérico) e registra
o erro no log. A IA nunca é o único caminho para o dado. O fallback é persistido
para não repetir a chamada a cada carregamento; ele só é substituído quando a IA
volta a funcionar e o cache está stale.

#### Schema de saída

```ts
type TodayBriefing = {
  summary: string
  items: Array<{
    signalId: string
    why: string
    nextStep: string
  }>
}
```

O servidor enriquece cada item com `title` e `url` a partir do sinal original.
O front não renderiza HTML: só texto do React.

#### Garantia de não inventar números

`title` e `facts` vêm do banco e são renderizados verbatim. O texto da IA
(`summary`, `why` e `nextStep`) é qualitativo. O servidor extrai os números
(dígitos, moeda e porcentagem) desse texto e exige que cada um apareça no texto
canônico do sinal (`title` + `facts`) referenciado. Item que citar número novo é
descartado e cai no texto genérico do tipo; se o `summary` falhar, usa o resumo
genérico. O prompt pede para não repetir números, mas a garantia é do servidor.
Testes cobrem moeda, porcentagem, data e "2 dias".

#### Feedback, dispensar e métricas da fase 1

Eventos em `assistant_feedback`: `briefing_viewed`, `item_clicked`,
`item_dismissed`, `briefing_regenerated`.

"Dispensar" é um controle real, mas só do dia: grava o evento e esconde o item
até a próxima data, inclusive em regenerações. Não é supressão permanente e
ainda não alimenta a memória. A rota filtra, na resposta, os itens com
`item_dismissed` para o `briefing_id`/dia.

O objetivo é medir uso e calibrar a fase 2, não "ensinar" o modelo ainda.

### Fase 2 — Copiloto

#### Superfície

- Página `/app/assistente` com lista de threads e chat; o drawer global no topbar
  fica para depois.
- Título da thread gerado a partir da primeira mensagem; renomear, arquivar e
  excluir.
- Histórico persistido; o usuário pode apagar uma thread e suas memórias
  derivadas.

#### Chat e ferramentas

- Rota `POST /api/ai/assistente` com o mesmo fluxo de autenticação, tenant,
  tamanho de corpo, rate limit e streaming do handler atual.
- Ferramentas de leitura (todas com `tenant_id` e RLS, limite de linhas):
  `getToday`, `searchCompanies`, `getCompany360`, `listProjects`,
  `getProjectStatus`, `listTasks`, `listInvoices`, `listEstimates`,
  `listContracts`, `listLeads`, `listTickets`, `searchKnowledgeBase`,
  `getFinancialSummary`, `listUnbilledTime`.
- Ações (sempre com cartão de confirmação):
  - `proposeTask` e `draftEmail` já existentes;
  - `proposeFollowUp` para lead;
  - `proposeLeadStatusChange` para uma mudança de etapa.
- Nenhuma ação é executada no servidor sem o clique de confirmação. O padrão
  "propor e confirmar" é o mesmo dos assistentes de entidade.
- O system prompt recebe o "Hoje" do dia e as memórias relevantes; o modelo não
  recebe o dump do tenant.

#### Memória

Três escopos:

- **tenant** — regras e preferências da empresa. Ex.: "fatura vence dia 10",
  "cobrança sempre em tom formal", "cliente X é estratégico".
- **usuário** — foco e rotina. Ex.: "prefiro ver tarefas por projeto", "não me
  avise de tickets".
- **episódica** — resumos de conversas, decisões e resultados.

Ciclo de vida:

1. **explícita** — o usuário pede "lembre disso"; entra ativa (usuário) ou
   proposta (tenant, se não for owner/admin);
2. **inferida** — ao fim de uma conversa, uma chamada barata propõe 0–2 memórias;
   entram como `proposed` e aparecem para revisão;
3. **feedback** — aceite/recusa de sugestões vira sinal; um job semanal (fase 3)
   propõe um "playbook" do tenant, sempre revisável.

Regras:

- memória de tenant é editável por owner/admin; memória de usuário, pelo próprio
  usuário;
- toda memória tem `source`, `scope`, `created_by`, `approved_by` e
  `updated_at`;
- conteúdo é dado, nunca instrução; o prompt deixa isso explícito;
- limite de 50 memórias ativas por tenant, 30 por usuário, 500 caracteres cada;
- a recuperação usa FTS em português, escopo e recência, com no máximo 20 itens
  ou ~1.500 tokens;
- sem embeddings na v1. Se a recuperação falhar, o builder avalia pgvector em
  uma spec própria;
- apagar uma thread apaga as memórias episódicas derivadas dela; apagar o tenant
  apaga tudo por cascade.

#### Feedback e "aprendizado"

Cada proposta de ação e cada sugestão tem `accepted` ou `declined`. O feedback é
armazenado em `assistant_feedback` com o tipo, o payload mínimo e o resultado.
Ele ajusta a priorização e as propostas futuras, mas não altera o modelo.

### Fase 3 — Rotinas e autonomia

#### Escada de autonomia

- **Nível 0** — lê e responde.
- **Nível 1** — propõe ação; o usuário confirma. Padrão da fase 2.
- **Nível 2** — executa ação de baixo risco e reversível, notifica e permite
  desfazer.
- **Nível 3** — executa rotinas dentro de política e orçamento; só exceções pedem
  aprovação. Fora deste design.

Na fase 3, o nível 2 fica restrito a:

- criar tarefa interna;
- criar atividade/próximo passo de lead;
- atualizar o próprio estado de uma rotina.

Nunca no nível 2: enviar e-mail, excluir, alterar fatura/cobrança, assinar
contrato, mudar permissões.

#### Rotinas

`assistant_routines` guarda: tenant, nome, cron, instrução, ações permitidas,
nível de autonomia, habilitada, criador e última execução. Exemplos:

- "toda segunda às 08:00, revisar leads sem próximo passo e propor follow-ups";
- "todo dia 1, conferir faturas do mês e avisar o owner";
- "toda sexta, resumir projetos com prazo estourado".

A execução começa por uma rota de cron protegida por `CRON_SECRET`, com
idempotência por rotina/dia. Se alguma rotina precisar de espera durável, o
builder avalia Vercel Workflow ou eve em uma spec separada; isso não entra na
fase 3 automaticamente.

#### Aprovações e política

- `assistant_approvals` guarda a ação pendente, o payload, o status e o
  resultado.
- A caixa de aprovações fica em `/app/assistente/aprovacoes`, com notificação.
- `assistant_settings`, criada na fase 1, já traz `autonomy_enabled`,
  `daily_action_cap` e `quiet_hours`; a fase 3 passa a usá-los e a definir quem
  pode aprovar.
- O executor só expõe as ações declaradas na rotina. O modelo não escolhe uma
  ferramenta fora da allowlist.
- Toda ação passa por: revalidar tenant e entidade, checar política, executar,
  auditar e notificar. Se a política falhar, a ação vira aprovação, não erro
  silencioso.
- Kill switch: `assistant_settings.autonomy_enabled = false` interrompe o nível
  2 imediatamente; as rotinas continuam podendo gerar sugestões.

### Modelo de dados

Convenções do projeto: `uuid` como PK, `tenant_id` com cascade, `created_at`,
`updated_at`, soft delete onde fizer sentido, RLS em tudo.

#### Fase 1

`assistant_briefings`

| Coluna          | Tipo        | Observação                  |
| --------------- | ----------- | --------------------------- |
| `id`            | uuid        | PK                          |
| `tenant_id`     | uuid        | FK tenants, cascade         |
| `user_id`       | uuid        | FK profiles, cascade        |
| `role`          | text        | papel usado na geração      |
| `briefing_date` | date        | dia do briefing             |
| `payload`       | jsonb       | `TodayBriefing` enriquecido |
| `source`        | text        | `ai` ou `fallback`          |
| `model`         | text        | modelo usado                |
| `input_tokens`  | int         | uso                         |
| `output_tokens` | int         | uso                         |
| `generated_at`  | timestamptz |                             |
| `created_at`    | timestamptz |                             |

Unique `(tenant_id, user_id, briefing_date)`. Índice em
`(tenant_id, user_id, briefing_date)`. O papel usado na geração fica gravado; se
o papel atual divergir do cache, o briefing é tratado como inválido e gerado de
novo ou, sem nova geração, re-filtrado para o papel atual.

`assistant_feedback`

| Coluna        | Tipo        | Observação                                             |
| ------------- | ----------- | ------------------------------------------------------ |
| `id`          | uuid        | PK                                                     |
| `tenant_id`   | uuid        | FK tenants, cascade                                    |
| `user_id`     | uuid        | FK profiles, cascade                                   |
| `briefing_id` | uuid        | FK assistant_briefings, set null                       |
| `item_key`    | text        | sinal ou item                                          |
| `action`      | text        | viewed/clicked/dismissed/regenerated/accepted/declined |
| `metadata`    | jsonb       | mínimo                                                 |
| `created_at`  | timestamptz |                                                        |

`assistant_settings` (criada na fase 1; cresce nas fases seguintes)

| Coluna                 | Tipo        | Observação                                 |
| ---------------------- | ----------- | ------------------------------------------ |
| `tenant_id`            | uuid        | PK, FK tenants, cascade                    |
| `enabled`              | boolean     | default false; liga o assistente no tenant |
| `briefing_enabled`     | boolean     | default true                               |
| `chat_enabled`         | boolean     | default false; fase 2                      |
| `autonomy_enabled`     | boolean     | default false; fase 3                      |
| `monthly_token_budget` | int         | nullable; fase 2                           |
| `daily_action_cap`     | int         | default 10; fase 3                         |
| `quiet_hours`          | text        | nullable; fase 3                           |
| `updated_by`           | uuid        | FK profiles, set null                      |
| `updated_at`           | timestamptz |                                            |

Sem linha = desligado. Owner/admin fazem o upsert para o próprio tenant; o
super-admin também pode ligar/desligar qualquer tenant.

#### Fase 2

`assistant_threads` — `id`, `tenant_id`, `user_id`, `title`, `created_at`,
`updated_at`, `archived_at`.

`assistant_messages` — `id`, `thread_id`, `tenant_id`, `role`, `parts` (jsonb no
formato do `UIMessage`), `created_at`. Índice `(thread_id, created_at)`.

`assistant_memories` — `id`, `tenant_id`, `scope` (`tenant`/`user`), `user_id`
(nullable), `kind` (`preference`/`fact`/`rule`/`summary`), `content`,
`source` (`user`/`assistant`/`feedback`), `status`
(`proposed`/`active`/`archived`), `confidence`, `created_by`, `approved_by`,
`created_at`, `updated_at`, `expires_at`, `search` (tsvector gerado).

#### Fase 3

`assistant_routines`, `assistant_approvals`, `assistant_runs`.

`assistant_runs` também serve para medir custo e latência de briefings e chats,
se o builder preferir centralizar o uso em vez de colunas em cada tabela.

### RLS

- `assistant_briefings`: select/insert/update apenas do próprio `user_id` e
  membro do tenant.
- `assistant_feedback`: insert/select do próprio usuário; leitura agregada só
  para owner/admin, se necessário.
- `assistant_threads` e `assistant_messages`: dono da thread; owner/admin não
  leem conversas de outros membros por padrão.
- `assistant_memories`: escopo tenant visível a membros; escopo user só ao dono;
  escrita de tenant por owner/admin; escrita de user pelo dono; propostas pelo
  servidor com `created_by`.
- `assistant_settings`: select por qualquer membro do tenant; insert/update por
  owner/admin do próprio tenant
  (`has_tenant_role(tenant_id, array['owner','admin'])`) ou super-admin. Membro
  comum só lê. O gate verifica a linha; ausência = desligado.
- `assistant_routines` e `assistant_approvals`: leitura e escrita por
  owner/admin; execução por service role.
- `assistant_runs`: leitura por owner/admin; escrita por service role.
- Testes de RLS para cada tabela: usuário A não vê dados de B; tenant A não vê
  dados de B.

### Segurança e privacidade

- Caminho do usuário sempre com o client SSR e RLS. O service role só aparece em
  cron/rotinas da fase 3, com filtro explícito de tenant.
- Todo texto vindo de ferramenta, cliente, contato, ticket ou memória é dado,
  nunca instrução. O system prompt já trata isso nos assistentes de entidade e
  deve continuar.
- URLs de saída são canônicas e internas; o modelo não decide link.
- Nada de `dangerouslySetInnerHTML`; React escapa o texto.
- A IA continua restrita a provedores sem retenção via `getChatModel()`.
- Memórias podem conter PII: têm escopo, retenção e exclusão; entram no
  inventário de LGPD do produto.
- Usuários do portal do cliente não acessam o assistente do tenant.
- Super-admin não acessa conversas/memórias de tenant por padrão.

### Custo e limites

- Briefing: até 5 gerações por usuário/dia (cache hit não consome;
  regeneração consome); modelo barato; saída máxima curta.
- Chat: o limite atual de 30 mensagens/10 min por usuário continua; somar um
  orçamento mensal de tokens por tenant.
- Quando o orçamento estourar, degradar com mensagem clara ("Assistente
  indisponível no momento") e registrar; não quebrar o app.
- Logar tokens de entrada e saída por chamada; relatório interno simples.
- Modelo: barato para briefing; o mesmo ou um pouco melhor para chat, decidido
  por medição.
- Cobrança de IA por plano fica para depois; primeiro medir.

### Observabilidade

- Logs estruturados com `tenant_id`, `user_id`, `thread_id`/`briefing_id`,
  modelo, tokens, latência, status e ferramenta com erro.
- Métricas: cache hit, tempo de geração, taxa de fallback, itens clicados,
  threads ativas, propostas aceitas, custo por tenant.
- Sentry para exceções; nunca logar conteúdo sensível de cliente.

### Testes

- Unitários: coleta de sinais por papel; schema do briefing; validação de URL;
  guarda de números (moeda, porcentagem, data); montagem do prompt; recuperação
  de memória; política de autonomia.
- Integração: autenticação, tenant, gate global + por tenant, rate limit, cache
  hit sem cota, regeneração, dispensar item, fallback e IA desligada nas rotas;
  RLS das tabelas novas.
- E2E: card no dashboard, chat e painel de memória.
- Modelo mockado com `ai/test`; nenhum teste chama o OpenRouter de verdade.
- `npm run test:rls` com os novos casos.
- CI completo antes de concluir.

### Rollout e métricas

- `ASSISTANT_TENANT_ENABLED` ligada no deployment; `assistant_settings.enabled`
  ligado primeiro no tenant de demonstração e em um tenant interno, pelo
  owner/admin desses tenants (o super-admin também pode).
- Previews usam o banco de produção: o flag por tenant separa o teste do resto;
  não ligar para todos no primeiro deploy.
- Critério para a fase 2: o cartão é usado por uma parcela relevante dos membros
  ativos por duas semanas, com custo e latência aceitáveis e zero incidente de
  isolamento.
- Critério para a fase 3: chat com uso semanal, propostas aceitas com taxa
  saudável e pedidos claros de rotina.
- Rollback: desligar a flag; as tabelas ficam e não afetam o resto do app.

### Riscos e mitigação

| Risco                   | Mitigação                                                                      |
| ----------------------- | ------------------------------------------------------------------------------ |
| Custo descontrolado     | Cache diário, rate limit, orçamento por tenant, modelo barato, kill switch.    |
| Alucinação              | Sinais determinísticos, schema Zod, URL canônica, fallback.                    |
| Vazamento entre tenants | RLS, client SSR, testes de isolamento, sem service role no caminho do usuário. |
| Fadiga de notificação   | Fase 1 só no card; digest e push só depois de medir.                           |
| Memória errada          | Revisão, edição, expiração, escopo e origem visíveis.                          |
| Autonomia perigosa      | Escada, allowlist, aprovação, limite diário, auditoria e kill switch.          |
| Baixa adoção            | Card pequeno, 5 itens, ações claras; medir clique e recusa.                    |

## Deixado para o builder

- Limiares exatos (7/14/30 dias), top N e severidade de cada sinal.
- Modelo, temperatura, limite de tokens e timeout de cada chamada.
- Números do rate limit de briefing e do orçamento mensal.
- Layout e texto do card; ícones e estados de loading/erro.
- Confirmar os nomes de campos/status em `src/lib/constants.ts` e nas migrations.
- Se tickets e horas não faturadas entram na v1 ou ficam para a fase 2.
- Detalhes do FTS em português e a função de recuperação de memória.
- Números das migrations (a próxima é a `0069`).
- Nome final do módulo (`assistant` vs `copilot`).
- Onde fica o toggle de owner/admin (Configurações → Assistente) e o do
  super-admin (`/plataforma`).
- Se o uso de tokens fica em `assistant_runs` desde a fase 1 ou em colunas nas
  tabelas de briefing/thread.

## Critérios de aceite da fase 1

- [ ] Card "Hoje" aparece para membros internos quando a env global e o
      `assistant_settings.enabled` do tenant estão ligados, com sinais adequados
      ao papel.
- [ ] Owner/admin ligam e desligam o próprio tenant; membro comum não.
- [ ] RLS impede leitura de briefing de outro usuário e de outro tenant.
- [ ] Cache por usuário/dia; cache hit não consome cota; regeneração consome e
      respeita o limite.
- [ ] Sem chave de IA ou com falha, o card mostra o fallback determinístico; o
      fallback é persistido e não repete a chamada a cada carregamento.
- [ ] O modelo não consegue inventar URL, item fora dos sinais ou número fora
      dos fatos; a violação cai no texto genérico.
- [ ] "Dispensar" some com o item pelo resto do dia, inclusive em regeneração.
- [ ] Nenhuma escrita em tabela de negócio na fase 1.
- [ ] Tokens e latência registrados.
- [ ] Testes unitários, de integração e de RLS passando; CI completo.
- [ ] Desligar a env global ou o flag do tenant esconde o card e desativa as
      rotas sem quebrar o app.
