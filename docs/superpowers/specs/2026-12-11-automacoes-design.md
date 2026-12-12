# Automações do tenant — regra em linguagem natural com simulação e log

Data: 11/12/2026 · Status: rascunho, aguardando a tradução fechar · Autor: Werner + agente

## Por que

O Copiloto já vai responder "o que está acontecendo" (cartão **Hoje**, fase 1) e
conversar com o usuário (fase 2). Falta o que transforma sugestão em rotina: o
usuário descrever em português uma regra da operação e o Orbit cumpri-la de forma
auditável.

O Inbox Zero provou que "regras em inglês simples" é a feature que as pessoas
usam de verdade — mais que o chat. A diferença de desenho aqui é a que torna a
regra vendável: **a regra é compilada uma vez, revisada por humano e executada
por código determinístico**, nunca interpretada pelo modelo a cada evento.

A tradução (etapa 1) e os bloqueadores de produção vêm antes. Esta spec existe
para não perder o desenho enquanto aquele trabalho fecha.

## Objetivos

1. **Criar uma regra** descrevendo o comportamento em linguagem natural, com o
   Orbit devolvendo a regra estruturada para o usuário revisar antes de salvar.
2. **Simular antes de ligar**: rodar a regra sobre os últimos 30 dias e mostrar o
   que ela teria feito, item por item, sem efeito nenhum.
3. **Registrar toda execução**: entrada, decisão, efeito, resultado, autor e
   custo, em um log consultável por regra e por entidade.
4. **Falhar fechado**: qualquer dúvida na compilação, no limite de cota ou na
   validação impede a ação, não a libera.

## Não é objetivo nesta versão

- **Ação sem confirmação em dado sensível**: mexer em cobrança, apagar registro,
  enviar e-mail a cliente e assinar contrato continua exigindo clique, como a
  fase 3 do Copiloto já define.
- **Gatilho de e-mail recebido**: depende da caixa de entrada, que não existe no
  Orbit. A regra nasce sobre dados do próprio CRM.
- **Canais externos** (Slack, WhatsApp).
- **Rotinas com horário e instrução própria** (fase 3 do Copiloto). Aqui a regra
  reage a evento ou roda no cron diário existente.
- **Regra compartilhada entre tenants** ou marketplace de regras.
- **Escrever código pelo usuário**: nenhuma regra executa expressão arbitrária.

## Anti-objetivos

Seria falha mesmo funcionando:

- regra salva que o usuário não entende — toda regra salva é legível em uma tela
  de revisão, com gatilho, condições e ações separados;
- regra que dispara sem log, ou cujo log não permite saber o que foi alterado;
- simulação que não corresponde à execução real (motor diferente para cada uma);
- ação em massa irreversível a partir de uma regra;
- custo de IA por evento, sem teto por tenant;
- regra que age em registro de outro tenant ou de outro usuário sem permissão.

## Restrições do projeto

- Next.js 15 (App Router), Supabase com RLS por `tenant_id`, deploy na Vercel.
- Toda chamada de IA passa por `getChatModel()` (`src/server/ai/model.ts`), com
  provedor sem retenção; `OPENROUTER_API_KEY` ausente = recurso desligado.
- Ações reusam o padrão de confirmação de `proposeTask`/`draftEmail`
  (`src/server/ai/assistant/`, `src/components/app/assistant/`).
- Server actions e rotas revalidam usuário, membership e tenant a cada chamada.
- Erros de banco por `dbError()`; erro de IA vira mensagem genérica em português.
- Migração nova pelo fluxo do projeto; não reaproveitar número de migração.
- Interface em pt-BR, de-DE e en, no `next-intl`, seguindo o que a etapa 1 fixar.
- Idioma do código: comentários e strings em português; símbolos em inglês.

## Abordagens consideradas

|                   | Abordagem                                                            | Prós                                                       | Contras                                                                                                         |
| ----------------- | -------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A                 | Modelo interpreta a regra em cada evento                             | Nada a compilar; aceita regra ambígua                      | Custo por evento, decisão não determinística, impossível de auditar; uma mudança de modelo muda o comportamento |
| **B (escolhida)** | Texto → DSL fechada (Zod) → revisão humana → execução determinística | Barato, auditável, testável, simulação idêntica à execução | Exige catálogo fechado de gatilhos/condições/ações; regra fora do catálogo é recusada                           |
| C                 | Formulário fixo, sem linguagem natural                               | Simples e seguro                                           | Perde a tese: o usuário teria de aprender a interface em vez de descrever o problema                            |

A linguagem natural entra **uma vez**, na criação. Em runtime, o motor lê a DSL.
Isso é a mesma disciplina do `Hoje`: a IA interpreta, o servidor decide.

## Decisões

### Catálogo v1 (fechado)

Gatilhos — evento ou varredura diária:

- `task.overdue` (tarefa venceu sem concluir)
- `task.created`
- `project.deadline_near` (prazo em N dias)
- `invoice.overdue` (fatura venceu sem pagamento)
- `invoice.due_soon`
- `contract.expiring` (vigência em N dias)
- `lead.stalled` (sem próximo passo há N dias)
- `ticket.idle` (sem atualização há N dias)
- `time.unbilled` (horas faturáveis não faturadas)
- `daily.scan` (varredura diária do tenant)

Condições — sempre sobre campos do próprio registro, com operador explícito
(`=`, `!=`, `>`, `<`, `>=`, `<=`, `in`, `is null`, `not contains`).

Ações:

- `create_task` (título, responsável, prazo)
- `propose_follow_up` (lead)
- `change_lead_stage`
- `add_comment` na entidade
- `notify_user` (sininho/push)
- `draft_email` (gera rascunho, nunca envia)
- `assign_ticket`
- `tag_entity`

Ação fora do catálogo → regra recusada com a lista do que existe. Não há
"interpretação criativa" na compilação: se o modelo não consegue mapear, a rota
devolve erro explicando o que falta.

### Fluxo de criação

1. Usuário escreve em linguagem natural e escolhe o escopo (tenant ou só ele).
2. `POST /api/ai/automacoes/compilar` valida sessão, tenant, cota e envia um
   prompt com o catálogo fechado; a resposta é um objeto Zod:
   `{ name, trigger, conditions[], actions[], explanation }`.
3. O servidor valida de novo contra o catálogo (nunca confia no modelo), monta a
   frase canônica em português e devolve para revisão.
4. O usuário revisa, ajusta por formulário (não por texto) e salva.
5. A regra é salva sempre em `mode = "suggest"`.

### Simulação

- `POST /api/ai/automacoes/:id/simular?dias=30`.
- Usa **o mesmo** motor da execução, com efeito desligado e relógio congelado.
- Lê no máximo 5.000 registros; acima disso, simula os 30 dias mais recentes e
  avisa que o recorte foi limitado.
- Saída: total de disparos, por dia, por entidade, com 5 exemplos completos
  (entrada, condição que passou, ação que teria sido tomada).
- Simulação não consome cota de execução, mas consome a cota de compilação/IA se
  precisar de texto. Padrão: simulação puramente determinística, sem IA.

### Execução

- Evento: hook de domínio publicado pelas mutações existentes; o handler da
  automação roda após o commit, em fila idempotente (`automation_runs` com
  chave `(rule_id, event_id)`).
- Varredura: cron diário já existente do projeto; cada regra de varredura roda
  uma vez por dia por tenant.
- `mode = "suggest"`: grava a sugestão e mostra em "Automações → Pendentes" com
  o mesmo cartão de confirmação do Copiloto.
- `mode = "act"`: só para ações não sensíveis (`tag_entity`, `add_comment`,
  `notify_user`, `assign_ticket`), ligado por owner/admin, com limite diário.
- Toda execução grava: `rule_id`, `event_id`, `entity_type`, `entity_id`,
  `mode`, `matched`, `action`, `result`, `error`, `tokens_in`, `tokens_out`,
  `duration_ms`, `created_at`.

### Tabelas

- `automation_rules`: `tenant_id`, `created_by`, `scope` (`tenant` | `user`),
  `user_id`, `name`, `description` (texto original do usuário),
  `definition` (jsonb, validado por Zod), `mode`, `status`
  (`active` | `paused`), `daily_limit`, `last_run_at`.
- `automation_runs`: o log acima, com RLS por tenant e índice
  `(tenant_id, rule_id, created_at desc)`.
- `automation_suggestions`: o que está pendente de confirmação em
  `mode = "suggest"`, com `status` (`pending` | `accepted` | `dismissed`).

### Limites e permissões

- 50 regras ativas por tenant, 20 por usuário; 200 execuções/dia por tenant;
  1.000 execuções/dia por instância como trava global.
- Owner/admin cria regra de escopo tenant e liga `mode = "act"`. Membro cria
  regra de escopo usuário, só em `suggest`.
- Kill switch em três níveis: `AUTOMATIONS_ENABLED` (deployment),
  `automation_settings.enabled` (tenant), `automation_rules.status` (regra).
  Desligado → rotas respondem 404/503 e nenhum run é criado.
- Regra desligada mantém o histórico; nada é apagado.

### Exemplos que a v1 precisa aceitar

```text
"Quando uma fatura vencer sem pagamento, me avise e crie uma tarefa de cobrança
para o responsável do cliente, com prazo de 2 dias."
→ invoice.overdue → create_task(prazo +2d) + notify_user(owner/admin)
```

```text
"Se um lead ficar 7 dias sem próximo passo, proponha um follow-up e mude a etapa
para 'em contato'."
→ lead.stalled(dias=7) → propose_follow_up + change_lead_stage("em contato")
```

```text
"Todo dia de manhã, liste horas faturáveis não faturadas e me avise se passar
de 10 horas no total."
→ daily.scan + time.unbilled → notify_user(se soma > 10h)
```

O terceiro exemplo exige **agregação** sobre o conjunto. A v1 aceita apenas
agregações simples declaradas no catálogo (`count`, `sum` de horas/valor) e
recusa o resto — melhor recusar do que inventar.

## O que fica para o construtor

- Nomes exatos de campos e status em `src/lib/constants.ts`; onde houver
  divergência com esta spec, vale o código.
- Unidade e formato do `definition` em jsonb (versão incluída para migração
  futura).
- Se o hook de evento usa fila própria ou `after()` do Next; decidir medindo o
  custo de uma tabela de fila a mais.
- Como o painel de "Pendentes" reusa o cartão de confirmação existente sem
  duplicar componente.
- Textos de interface nos três idiomas, seguindo o padrão da etapa 1.

## Ordem de implementação

1. Migração + RLS + testes de isolamento das três tabelas.
2. Motor determinístico puro (gatilho + condição + ação), sem IA e sem rota.
3. Simulação sobre o motor, com testes de recorte e de limite.
4. Compilação por IA com catálogo fechado, validação e frase canônica.
5. Tela de regras, revisão e simulação.
6. Execução por evento e por cron, com idempotência.
7. Modo `act` para as quatro ações não sensíveis.

## Documentos relacionados

- `2026-12-01-assistente-do-tenant-design.md` — Copiloto, fases 1 a 3.
- `2026-12-03-copiloto-nucleo-design.md` — núcleo da fase 2.
- `2026-11-20-envio-documentos-design.md` — envio de orçamento e fatura.
- `C:\Arquivos Importantes\Documentação Projetos\projetos\orbit-crm\ideias-do-inbox-zero.md`
  — itens O1, O3, O4, O5, O6 e O7 (origem deste desenho).
