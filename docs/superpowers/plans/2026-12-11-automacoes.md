# Automações do tenant — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que o usuário descreva uma regra da operação em português, revise a
regra estruturada, simule os últimos 30 dias e ligue a automação com log e limite.

**Architecture:** A linguagem natural é compilada **uma vez** por IA em uma DSL fechada
(`AutomationDefinition`, validada por Zod) e revisada por humano; a execução lê a DSL e
roda código determinístico. Simulação e produção usam o mesmo motor
(`matchDefinition` + `planActions`). Toda execução passa por `automation_runs`, com
chave de idempotência `(rule_id, event_id)`.

**Tech Stack:** Next.js 15 (App Router), Supabase/Postgres com RLS, Zod, Vitest,
`next-intl`, Vercel Cron (o diário já existente de `reminders`).

**Spec:** `docs/superpowers/specs/2026-12-11-automacoes-design.md`

**Decisão que se afasta da spec:** a spec pede `explanation` vindo do modelo. Aqui o
modelo devolve **só** `{ name, definition }`; `canonical` e `explanation` são gerados
pelo servidor a partir da DSL (`describeDefinition`). Isso elimina a guarda de números
na criação e mantém o modelo na função de interpretar.

## Global Constraints

- Antes de concluir qualquer tarefa: `npm run format:check`, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build` (AGENTS.md).
- Migrations: SQL novo em `supabase/migrations/`, numeração sequencial (esta é a
  `0080`); nunca editar migration aplicada.
- Nunca `git add .` — adicionar arquivos explicitamente.
- Commit no padrão `tipo: descrição`, em português.
- Toda tabela de negócio tem `tenant_id` e RLS; o app usa `anon key`.
- Server actions e rotas revalidam usuário, membership e tenant a cada chamada; nunca
  confiar em id vindo do cliente.
- Erro de banco por `dbError()` (`src/lib/db-error.ts`); erro de IA vira mensagem
  genérica em português, detalhe só no log.
- Toda chamada de IA passa por `getChatModel()` (`src/server/ai/model.ts`).
- Textos de interface novos entram em `src/messages/{pt-BR,de-DE,en}.json`.
- Símbolos em inglês, comentários e strings em português.
- Flags: `AUTOMATIONS_ENABLED` (deployment) + `automation_settings.enabled` (tenant)
  - `automation_rules.status` (regra). Desligado → 404, sem criar run.

## Review Focus

- **`conditions: []` casa com tudo.** Esperado: simulação mostra o volume antes de
  ligar; execução respeita `daily_limit`; nada dispara em massa por omissão.
- **`daily_limit` zero ou negativo.** Esperado: validação recusa (`min(1)`); nunca
  vira "ilimitado".
- **Dois eventos simultâneos do mesmo registro.** Esperado: uma execução só (PK de
  `automation_runs`; o segundo vê `claimed = false`).
- **Membro comum tentando escopo `tenant` ou `mode = act`.** Esperado: recusa no
  servidor, não só esconder o botão.
- **Virada do dia no fuso.** Esperado: contagem diária e varredura usam o fuso da
  pessoa/tenant, não UTC (senão o limite reseta às 21h de São Paulo).
- **Regra antiga com campo que sumiu do catálogo.** Esperado: a leitura valida e
  pausa a regra com log; o cron não quebra.

---

### Task 1: Migração, RLS e tipos

**Files:**

- Create: `supabase/migrations/0080_automations.sql`
- Create: `tests/rls/automations.test.ts`
- Modify: `src/lib/database.types.ts` (regenerado, não editado à mão)

**Interfaces:**

- Produces: tabelas `automation_settings`, `automation_rules`, `automation_runs`,
  `automation_suggestions` (colunas exatamente como abaixo), e os tipos
  `Database["public"]["Tables"]["automation_rules"]["Row"]` etc.

- [ ] **Step 1: Escrever a migração**

```sql
-- supabase/migrations/0080_automations.sql
-- Orbit CRM — automações: regra, execução e sugestão pendente

create table if not exists public.automation_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  scope text not null check (scope in ('tenant', 'user')),
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 120),
  description text not null check (char_length(description) between 10 and 2000),
  definition jsonb not null check (octet_length(definition::text) <= 8000),
  mode text not null default 'suggest' check (mode in ('suggest', 'act')),
  status text not null default 'active' check (status in ('active', 'paused')),
  daily_limit smallint not null default 20 check (daily_limit between 1 and 200),
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'user') = (user_id is not null))
);

create index if not exists automation_rules_tenant_idx
  on public.automation_rules (tenant_id, status, updated_at desc);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  event_id text not null,
  entity_type text not null,
  entity_id uuid not null,
  mode text not null check (mode in ('suggest', 'act')),
  matched boolean not null default true,
  action text,
  result jsonb,
  error text,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  unique (rule_id, event_id)
);

create index if not exists automation_runs_tenant_idx
  on public.automation_runs (tenant_id, created_at desc);
create index if not exists automation_runs_rule_idx
  on public.automation_runs (rule_id, created_at desc);

create table if not exists public.automation_suggestions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  run_id uuid not null references public.automation_runs (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  params jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (run_id)
);

create index if not exists automation_suggestions_pending_idx
  on public.automation_suggestions (tenant_id, status, created_at desc);

drop trigger if exists automation_settings_set_updated_at on public.automation_settings;
create trigger automation_settings_set_updated_at
  before update on public.automation_settings
  for each row execute function public.set_updated_at();

drop trigger if exists automation_rules_set_updated_at on public.automation_rules;
create trigger automation_rules_set_updated_at
  before update on public.automation_rules
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.automation_rules to authenticated;
grant select, insert, update on public.automation_runs to authenticated;
grant select, insert, update on public.automation_suggestions to authenticated;
grant select, update on public.automation_settings to authenticated;
grant all on public.automation_settings, public.automation_rules,
  public.automation_runs, public.automation_suggestions to service_role, postgres;

alter table public.automation_settings enable row level security;
alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_suggestions enable row level security;

create policy "automation_settings_select" on public.automation_settings
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_settings_update" on public.automation_settings
  for update to authenticated
  using (exists (select 1 from public.memberships m
                 where m.tenant_id = automation_settings.tenant_id
                   and m.user_id = auth.uid() and m.role in ('owner', 'admin')))
  with check (exists (select 1 from public.memberships m
                      where m.tenant_id = automation_settings.tenant_id
                        and m.user_id = auth.uid() and m.role in ('owner', 'admin')));

create policy "automation_rules_select" on public.automation_rules
  for select to authenticated
  using (public.is_tenant_member(tenant_id)
         and (scope = 'tenant' or user_id = auth.uid()));
create policy "automation_rules_insert" on public.automation_rules
  for insert to authenticated
  with check (created_by = auth.uid()
              and public.is_tenant_member(tenant_id)
              and (scope = 'user' and user_id = auth.uid()
                   or scope = 'tenant' and exists (
                     select 1 from public.memberships m
                     where m.tenant_id = automation_rules.tenant_id
                       and m.user_id = auth.uid() and m.role in ('owner', 'admin'))));
create policy "automation_rules_update" on public.automation_rules
  for update to authenticated
  using (public.is_tenant_member(tenant_id)
         and (created_by = auth.uid() or exists (
           select 1 from public.memberships m
           where m.tenant_id = automation_rules.tenant_id
             and m.user_id = auth.uid() and m.role in ('owner', 'admin'))));
create policy "automation_rules_delete" on public.automation_rules
  for delete to authenticated
  using (created_by = auth.uid() or exists (
           select 1 from public.memberships m
           where m.tenant_id = automation_rules.tenant_id
             and m.user_id = auth.uid() and m.role in ('owner', 'admin')));

create policy "automation_runs_select" on public.automation_runs
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_runs_insert" on public.automation_runs
  for insert to authenticated with check (public.is_tenant_member(tenant_id));
create policy "automation_runs_update" on public.automation_runs
  for update to authenticated using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

create policy "automation_suggestions_select" on public.automation_suggestions
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "automation_suggestions_insert" on public.automation_suggestions
  for insert to authenticated with check (public.is_tenant_member(tenant_id));
create policy "automation_suggestions_update" on public.automation_suggestions
  for update to authenticated using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));
```

- [ ] **Step 2: Aplicar no banco local e regenerar tipos**

Run: `npm run db:reset` (recria o banco **local**), depois `npm run db:types`
Esperado: migration aplica sem erro; `database.types.ts` passa a ter as quatro tabelas.
Se `npm run db:types` exigir projeto remoto, gere contra o local com
`npx supabase gen types typescript --local > src/lib/database.types.ts`.

- [ ] **Step 3: Escrever o teste de RLS**

Copie a estrutura de `tests/rls/copilot.test.ts`. Cenários, com dois tenants (`t1`,
`t2`) e três usuários (owner de `t1`, member de `t1`, owner de `t2`):

```ts
it("member não vê regra de escopo user de outro membro", ...)
it("member não insere regra de escopo tenant", ...)
it("member não altera automation_settings", ...)
it("owner de t1 não lê automation_runs de t2", ...)
it("sugestão pendente aparece só para o tenant dono", ...)
```

- [ ] **Step 4: Rodar o teste de RLS**

Run: `npm run test:rls`
Esperado: PASS nos cinco cenários; nenhum vaza entre tenants.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0080_automations.sql tests/rls/automations.test.ts src/lib/database.types.ts
git commit -m "feat(automacoes): tabelas, RLS e tipos"
```

---

### Task 2: Catálogo e schema da DSL

**Files:**

- Create: `src/lib/ai/automations.ts`
- Create: `tests/unit/automations-schema.test.ts`

**Interfaces:**

- Produces:
  - `AUTOMATION_TRIGGERS: readonly AutomationTrigger[]`
  - `AUTOMATION_ACTIONS: readonly AutomationAction[]`
  - `CONDITION_OPERATORS: readonly ConditionOperator[]`
  - `AUTOMATION_FIELDS: Record<AutomationTrigger, readonly string[]>`
  - `AUTOMATION_LIMITS = { rulesPerTenant: 50, rulesPerUser: 20, runsPerTenantPerDay: 200, runsPerInstancePerDay: 1000, conditionsPerRule: 5, actionsPerRule: 3, simulateMaxRecords: 5000, simulateDays: 30 }`
  - `automationDefinitionSchema: z.ZodType<AutomationDefinition>`
  - `type AutomationDefinition = { version: 1; trigger: AutomationTrigger; days?: number; conditions: AutomationCondition[]; actions: AutomationActionSpec[] }`
  - `type AutomationCondition = { field: string; op: ConditionOperator; value?: string | number | boolean | string[] }`
  - `type AutomationActionSpec = { action: AutomationAction; params: Record<string, string | number | boolean> }`
  - `automationModeSchema: z.ZodEnum<["suggest","act"]>`
  - `describeDefinition(definition: AutomationDefinition): string`

- [ ] **Step 1: Escrever o teste que falha**

```ts
import { describe, expect, it } from "vitest"
import {
  AUTOMATION_FIELDS,
  automationDefinitionSchema,
  describeDefinition,
} from "@/lib/ai/automations"

describe("automationDefinitionSchema", () => {
  it("aceita regra de fatura vencida com duas ações", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "invoice.overdue",
      conditions: [{ field: "status", op: "eq", value: 1 }],
      actions: [
        { action: "notify_user", params: { to: "owner" } },
        {
          action: "create_task",
          params: { title: "Cobrar fatura", due_in_days: 2 },
        },
      ],
    })
    expect(parsed.success).toBe(true)
  })

  it("recusa campo que não pertence ao gatilho", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "invoice.overdue",
      conditions: [{ field: "assignee_id", op: "is_null" }],
      actions: [{ action: "notify_user", params: {} }],
    })
    expect(parsed.success).toBe(false)
  })

  it("recusa mais de 3 ações", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "task.overdue",
      conditions: [],
      actions: Array.from({ length: 4 }, () => ({
        action: "notify_user",
        params: {},
      })),
    })
    expect(parsed.success).toBe(false)
  })

  it("recusa gatilho desconhecido", () => {
    expect(
      automationDefinitionSchema.safeParse({
        version: 1,
        trigger: "invoice.paid",
        conditions: [],
        actions: [{ action: "notify_user", params: {} }],
      }).success,
    ).toBe(false)
  })

  it("descreve a regra em português", () => {
    const text = describeDefinition({
      version: 1,
      trigger: "lead.stalled",
      days: 7,
      conditions: [],
      actions: [{ action: "propose_follow_up", params: {} }],
    })
    expect(text).toContain("7 dias")
    expect(text).toContain("follow-up")
  })

  it("todo gatilho declara ao menos um campo", () => {
    for (const fields of Object.values(AUTOMATION_FIELDS)) {
      expect(fields.length).toBeGreaterThan(0)
    }
  })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-schema.test.ts`
Esperado: FAIL — módulo `@/lib/ai/automations` não existe.

- [ ] **Step 3: Implementar o catálogo**

`AUTOMATION_TRIGGERS` (10, exatamente estes): `task.overdue`, `task.created`,
`project.deadline_near`, `invoice.overdue`, `invoice.due_soon`, `contract.expiring`,
`lead.stalled`, `ticket.idle`, `time.unbilled`, `daily.scan`.

`AUTOMATION_FIELDS` — campos consultáveis por gatilho (mínimo):
`invoice.*`: `status`, `total`, `currency`, `days_overdue`, `company_id`;
`task.*`: `status`, `priority`, `due_date`, `assignee_id`, `project_id`;
`project.deadline_near`: `status`, `deadline_in_days`, `client_id`;
`contract.expiring`: `status`, `expires_in_days`, `client_id`;
`lead.stalled`: `status`, `days_without_next_step`, `assignee_id`, `source_id`;
`ticket.idle`: `status`, `priority`, `days_without_update`, `assignee_id`;
`time.unbilled`: `is_billable`, `hours`, `user_id`, `project_id`;
`daily.scan`: `count`, `sum_hours`.

`AUTOMATION_ACTIONS` (8): `create_task`, `propose_follow_up`, `change_lead_stage`,
`add_comment`, `notify_user`, `draft_email`, `assign_ticket`, `tag_entity`.

`describeDefinition` monta a frase canônica em português a partir de mapas de rótulo
por gatilho/ação; sem IA e sem dígitos inventados.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-schema.test.ts`
Esperado: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/automations.ts tests/unit/automations-schema.test.ts
git commit -m "feat(automacoes): catalogo fechado e schema da regra"
```

---

### Task 3: Motor determinístico

**Files:**

- Create: `src/server/automations/engine.ts`
- Create: `tests/unit/automations-engine.test.ts`

**Interfaces:**

- Consumes: `AutomationDefinition`, `ConditionOperator`, `AutomationAction` (Task 2).
- Produces:
  - `type AutomationEntity = "task" | "project" | "invoice" | "contract" | "lead" | "ticket" | "time"`
  - `type AutomationRecord = { entityType: AutomationEntity; entityId: string; values: Record<string, string | number | boolean | null>; facts: string[]; url: string }`
  - `type PlannedAction = { action: AutomationAction; params: Record<string, string | number | boolean> }`
  - `type MatchResult = { matched: boolean; failedField?: string }`
  - `compare(op: ConditionOperator, value: unknown, expected: unknown): boolean`
  - `matchDefinition(definition: AutomationDefinition, record: AutomationRecord): MatchResult`
  - `planActions(definition: AutomationDefinition, record: AutomationRecord): PlannedAction[]`

- [ ] **Step 1: Escrever o teste que falha**

```ts
import { describe, expect, it } from "vitest"
import type { AutomationDefinition } from "@/lib/ai/automations"
import {
  compare,
  matchDefinition,
  planActions,
  type AutomationRecord,
} from "@/server/automations/engine"

const invoice: AutomationRecord = {
  entityType: "invoice",
  entityId: "11111111-1111-1111-1111-111111111111",
  values: { status: 1, total: 4200, days_overdue: 3 },
  facts: ["Fatura INV-104, R$ 4.200,00, vencida há 3 dias"],
  url: "/app/faturas/11111111-1111-1111-1111-111111111111",
}

const rule: AutomationDefinition = {
  version: 1,
  trigger: "invoice.overdue",
  conditions: [
    { field: "status", op: "eq", value: 1 },
    { field: "days_overdue", op: "gte", value: 1 },
  ],
  actions: [{ action: "notify_user", params: { to: "owner" } }],
}

describe("engine", () => {
  it("compara números, texto, nulo e lista", () => {
    expect(compare("gt", 5000, 4200)).toBe(true)
    expect(compare("in", 4, [1, 2, 3])).toBe(false)
    expect(compare("is_null", null, undefined)).toBe(true)
    expect(compare("contains", "Padaria Central", "central")).toBe(true)
    expect(compare("gte", "abc", 1)).toBe(false)
  })

  it("casa quando todas as condições passam", () => {
    expect(matchDefinition(rule, invoice).matched).toBe(true)
  })

  it("não casa e informa o campo que falhou", () => {
    const strict = {
      ...rule,
      conditions: [{ field: "total", op: "gt", value: 10000 }],
    }
    expect(matchDefinition(strict, invoice)).toEqual({
      matched: false,
      failedField: "total",
    })
  })

  it("lista vazia de condições casa com tudo", () => {
    expect(matchDefinition({ ...rule, conditions: [] }, invoice).matched).toBe(
      true,
    )
  })

  it("campo ausente não casa", () => {
    const missing = {
      ...rule,
      conditions: [{ field: "assignee_id", op: "is_null" }],
    }
    expect(matchDefinition(missing, invoice).matched).toBe(false)
  })

  it("planeja as ações na ordem da regra", () => {
    const planned = planActions(
      {
        ...rule,
        actions: [
          {
            action: "create_task",
            params: { title: "Cobrar", due_in_days: 2 },
          },
          { action: "notify_user", params: { to: "owner" } },
        ],
      },
      invoice,
    )
    expect(planned.map((a) => a.action)).toEqual(["create_task", "notify_user"])
  })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-engine.test.ts`
Esperado: FAIL — módulo não existe.

- [ ] **Step 3: Implementar o motor**

Regras de `compare`: número com número compara numericamente; string com string
compara por igualdade, `contains`/`not_contains` em minúsculas; `in` exige array;
`is_null`/`not_null` olham `null`/`undefined`; tipos incompatíveis devolvem `false`
(nunca lançam). `matchDefinition` percorre na ordem e para no primeiro falso,
devolvendo `failedField`. `planActions` devolve cópia das ações, sem tocar no banco.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-engine.test.ts`
Esperado: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/engine.ts tests/unit/automations-engine.test.ts
git commit -m "feat(automacoes): motor deterministico de regra"
```

---

### Task 4: Consultas e estado da regra

**Files:**

- Create: `src/server/queries/automations.ts`
- Create: `tests/unit/automations-queries.test.ts`

**Interfaces:**

- Consumes: `AutomationDefinition`, `AutomationMode` (Task 2); `AutomationRecord` (Task 3).
- Produces:
  - `type AutomationRuleRow = { id: string; tenantId: string; createdBy: string; scope: "tenant" | "user"; userId: string | null; name: string; description: string; definition: AutomationDefinition; mode: AutomationMode; status: "active" | "paused"; dailyLimit: number; lastRunAt: string | null }`
  - `isAutomationsEnabled(tenantId: string, client?: SupabaseClient<Database>): Promise<boolean>`
  - `listRules(input: { tenantId: string; userId: string; role: Role; client: SupabaseClient<Database> }): Promise<AutomationRuleRow[]>`
  - `getRule(input: { id: string; tenantId: string; userId: string; role: Role; client: SupabaseClient<Database> }): Promise<AutomationRuleRow | null>`
  - `countActiveRules(input: { tenantId: string; userId: string; client: SupabaseClient<Database> }): Promise<{ tenant: number; user: number }>`
  - `countRunsToday(input: { tenantId: string; ruleId: string; dayStartUtc: string; client: SupabaseClient<Database> }): Promise<number>`
  - `claimRun(input: { tenantId: string; ruleId: string; eventId: string; entityType: AutomationEntity; entityId: string; mode: AutomationMode; client: SupabaseClient<Database> }): Promise<{ claimed: boolean; runId: string | null }>`
  - `finishRun(input: { runId: string; action: string | null; result: Json; error: string | null; durationMs: number; client: SupabaseClient<Database> }): Promise<void>`
  - `insertSuggestion(input: { tenantId: string; ruleId: string; runId: string; entityType: AutomationEntity; entityId: string; action: string; params: Json; client: SupabaseClient<Database> }): Promise<void>`
  - `listPendingSuggestions(input: { tenantId: string; client: SupabaseClient<Database>; limit?: number }): Promise<AutomationSuggestionRow[]>`
  - `resolveSuggestion(input: { id: string; tenantId: string; decision: "accepted" | "dismissed"; client: SupabaseClient<Database> }): Promise<boolean>`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("claimRun devolve claimed=false quando o evento já foi executado", async () => {
  const client = fakeClient({ insertError: { code: "23505", message: "duplicate" } })
  await expect(
    claimRun({ tenantId: "t1", ruleId: "r1", eventId: "e1", entityType: "invoice",
      entityId: "i1", mode: "suggest", client }),
  ).resolves.toEqual({ claimed: false, runId: null })
})

it("claimRun usa (rule_id, event_id) como chave", async () => { /* confere o payload do insert */ })

it("isAutomationsEnabled é false quando não há linha", async () => { ... })
it("regra com definition inválida volta null e loga", async () => { ... })
it("countRunsToday conta só o dia UTC informado", async () => { ... })
```

Use um cliente falso mínimo no estilo de `tests/unit/ai-test-utils.ts`
(`from().select().eq().insert().maybeSingle()` encadeáveis).

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-queries.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar as consultas**

- Toda leitura filtra `tenant_id` explicitamente **e** deixa a RLS atuar.
- `listRules`: escopo `tenant` ou `user_id = userId`; ordena por `updated_at desc`.
- `getRule`: `maybeSingle`; valida `definition` com `automationDefinitionSchema` e
  devolve `null` + `logger.warn("automation.rule_invalid", { rule_id })` se falhar
  (Review Focus: regra antiga não derruba o cron).
- `claimRun`: `insert ... on conflict (rule_id, event_id) do nothing`, `.select("id")`;
  `data.length === 1` → claimed; erro `23505` (ou data vazio) → `{ claimed: false, runId: null }`.
- `countRunsToday`: `count` exato com `gte("created_at", dayStartUtc)` e `eq("rule_id")`.
- `resolveSuggestion`: `update` condicionado a `status = 'pending'`, grava
  `resolved_at`; devolve `false` se nenhuma linha mudou.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-queries.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/queries/automations.ts tests/unit/automations-queries.test.ts
git commit -m "feat(automacoes): consultas, idempotencia e sugestoes"
```

---

### Task 5: Fontes de candidatos (as 10 consultas)

**Files:**

- Create: `src/server/automations/sources.ts`
- Create: `tests/unit/automations-sources.test.ts`

**Interfaces:**

- Consumes: `AutomationTrigger`, `AutomationDefinition` (Task 2); `AutomationRecord` (Task 3).
- Produces:
  - `type AutomationContext = { tenantId: string; userId: string; role: Role; client: SupabaseClient<Database>; now: Date; timeZone: string }`
  - `collectCandidates(input: { trigger: AutomationTrigger; definition: AutomationDefinition; ctx: AutomationContext }): Promise<AutomationRecord[]>`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("invoice.overdue lê status 1/3 com due_date passado", async () => {
  const { client, calls } = fakeSupabase({ rows: [invoiceRow] })
  const records = await collectCandidates({
    trigger: "invoice.overdue",
    definition: { version: 1, trigger: "invoice.overdue", conditions: [], actions: [] },
    ctx: ctxWith(client),
  })
  expect(calls).toContainEqual({ table: "invoices", f: "in", col: "status", v: [1, 3] })
  expect(records[0].values.days_overdue).toBe(3)
})

it("lead.stalled usa o days da definição (padrão 7)", async () => { ... })
it("ticket.idle para no limite de 500 linhas", async () => { ... })
it("time.unbilled soma horas faturáveis não faturadas", async () => { ... })
it("daily.scan devolve um único registro agregado", async () => { ... })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-sources.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar as fontes**

Uma função por gatilho, registro devolvido no formato `AutomationRecord`. Status e
limiares vêm de `src/lib/constants.ts`:

- `invoice.overdue` → `invoices` com `status in (1, 3)` e `due_date < hoje`
  (`days_overdue` calculado no fuso de `ctx`).
- `invoice.due_soon` → `status in (1, 3)` e `due_date <= hoje + N` (N = `definition.days ?? 7`).
- `task.overdue` → `tasks` com `status != 5` e `due_date < hoje`.
- `task.created` → último dia de `tasks` criadas.
- `project.deadline_near` → `projects` com `status not in (4, 5)` e `deadline <= hoje + N`.
- `contract.expiring` → `contracts` com `status = 1` e `end_date <= hoje + N`.
- `lead.stalled` → `lead_activities` com `next_step_at` no passado e
  `next_step_done_at` nulo, agrupado por lead; para lead sem próximo passo, usa a
  última atividade. `days_without_next_step` calculado no fuso de `ctx`.
- `ticket.idle` → `tickets` com `status not in (4, 5, 6)` e `updated_at` antigo.
- `time.unbilled` → `time_entries` com `is_billable = true` e `billed = false`;
  agrega por `project_id` (soma de horas).
- `daily.scan` → um registro agregado (`count`, `sum_hours`) para o tenant.

Cada consulta: `eq("tenant_id", ctx.tenantId)`, `limit(500)`, colunas nomeadas,
`dbError("automation.sources", error)` e `[]` em erro. Datas calculadas com
`todayIso`/helpers de `src/lib/format.ts` e `ctx.timeZone` — nunca `new Date()` solto.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-sources.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/sources.ts tests/unit/automations-sources.test.ts
git commit -m "feat(automacoes): fontes de candidatos por gatilho"
```

---

### Task 6: Simulação (dry-run)

**Files:**

- Create: `src/server/automations/simulate.ts`
- Create: `tests/unit/automations-simulate.test.ts`

**Interfaces:**

- Consumes: `collectCandidates`, `AutomationContext` (Task 5); `matchDefinition`,
  `planActions`, `AutomationRecord` (Task 3); `AUTOMATION_LIMITS` (Task 2).
- Produces:
  - `type SimulationItem = { entityType: AutomationEntity; entityId: string; title: string; url: string; actions: PlannedAction[] }`
  - `type SimulationResult = { scanned: number; matched: number; truncated: boolean; days: number; items: SimulationItem[] }`
  - `simulateRule(input: { definition: AutomationDefinition; ctx: AutomationContext; days: number }): Promise<SimulationResult>`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("conta só os registros que casam", async () => {
  const result = await simulateRule({ definition: rule, ctx, days: 30 })
  expect(result.scanned).toBe(12)
  expect(result.matched).toBe(3)
  expect(result.items).toHaveLength(3)
})

it("marca truncated quando passa de 5000 registros e corta em 5 exemplos", async () => { ... })
it("limita days a 30 mesmo se pedirem 90", async () => { ... })
it("não escreve nada no banco", async () => { /* o cliente falso não recebe insert/update */ })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-simulate.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar a simulação**

`collectCandidates` (Task 5) → `matchDefinition` (Task 3) → `planActions` (Task 3).
`days` = `Math.min(input.days, AUTOMATION_LIMITS.simulateDays)`. Se
`records.length > AUTOMATION_LIMITS.simulateMaxRecords`, processa os primeiros 5000 e
`truncated = true`. Devolve no máximo 5 `items` (os primeiros que casaram). Zero
chamadas de IA e zero escrita.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-simulate.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/simulate.ts tests/unit/automations-simulate.test.ts
git commit -m "feat(automacoes): simulacao retroativa com o mesmo motor"
```

---

### Task 7: Executores das 8 ações

**Files:**

- Create: `src/server/automations/executors.ts`
- Create: `tests/unit/automations-executors.test.ts`

**Interfaces:**

- Consumes: `insertTask` (`src/server/tasks/insert-task.ts`), `insertLeadActivity`
  (`src/server/leads/insert-activity.ts`), `setLeadStatus`
  (`src/server/leads/set-status.ts`), `createNotification`
  (`src/server/notifications.ts`); `AutomationRecord` (Task 3); `AutomationAction`
  (Task 2).
- Produces:
  - `type ExecutorInput = { tenantId: string; userId: string; record: AutomationRecord; params: Record<string, string | number | boolean> }`
  - `type ExecutorResult = { entityId?: string; url?: string }`
  - `EXECUTORS: Partial<Record<AutomationAction, (input: ExecutorInput) => Promise<ExecutorResult>>>`
    com as 8 entradas de `AUTOMATION_ACTIONS`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("create_task chama insertTask com título, prazo e responsável", async () => {
  const out = await EXECUTORS.create_task!({
    tenantId: "t1", userId: "u1", record: invoice,
    params: { title: "Cobrar", due_in_days: 2 },
  })
  expect(insertTaskMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Cobrar" }))
  expect(out.url).toContain("/app/tarefas/")
})

it("draft_email nunca envia (só grava rascunho)", async () => {
  await EXECUTORS.draft_email!({ tenantId: "t1", userId: "u1", record: invoice, params: {} })
  expect(sendEmailMock).not.toHaveBeenCalled()
})

it("parâmetro inválido devolve erro e não grava", async () => {
  await expect(
    EXECUTORS.create_task!({ tenantId: "t1", userId: "u1", record: invoice, params: { title: "" } }),
  ).rejects.toThrow("titulo_obrigatorio")
})

it("assign_ticket devolve url do ticket", async () => { ... })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-executors.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar os executores**

Cada executor valida `params` com um Zod local, reusa a função de domínio que já
existe (não duplicar regra de negócio) e devolve `{ entityId, url }` com o caminho
canônico. `draft_email` grava rascunho e **não** importa nada de envio. `notify_user`
usa `createNotification` com texto vindo de `record.facts`, nunca de modelo.
`change_lead_stage` valida a etapa contra o funil do tenant antes de chamar
`setLeadStatus`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-executors.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/executors.ts tests/unit/automations-executors.test.ts
git commit -m "feat(automacoes): executores das acoes"
```

---

### Task 8: Execução com idempotência e limite diário

**Files:**

- Create: `src/server/automations/execute.ts`
- Create: `tests/unit/automations-execute.test.ts`

**Interfaces:**

- Consumes: `AutomationRuleRow`, `claimRun`, `finishRun`, `countRunsToday`,
  `insertSuggestion` (Task 4); `matchDefinition`, `planActions` (Task 3);
  `AUTOMATION_LIMITS` (Task 2); `EXECUTORS` (Task 7).
- Produces:
  - `type AutomationOutcome = { kind: "suggested" | "executed" | "skipped" | "failed"; runId: string | null; reason?: "limit" | "duplicate" | "no_match" | "act_not_allowed" }`
  - `executeRule(input: { rule: AutomationRuleRow; record: AutomationRecord; eventId: string; ctx: AutomationContext }): Promise<AutomationOutcome>`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("não casa: não cria run", async () => {
  expect((await executeRule({ rule, record: other, eventId: "e1", ctx })).kind).toBe("skipped")
})

it("casou em suggest: cria run e sugestao pendente", async () => {
  const out = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
  expect(out.kind).toBe("suggested")
  expect(suggestions[0]).toMatchObject({ action: "notify_user", status: "pending" })
})

it("mesmo eventId duas vezes executa uma so vez", async () => {
  await executeRule({ rule, record: invoice, eventId: "e1", ctx })
  const second = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
  expect(second).toEqual({ kind: "skipped", runId: null, reason: "duplicate" })
})

it("estouro do limite diario nao cria run", async () => {
  // countRunsToday = rule.dailyLimit
  expect((await executeRule({ rule, record: invoice, eventId: "e2", ctx })).reason).toBe("limit")
})

it("modo act so executa acao reversivel", async () => {
  const act = { ...rule, mode: "act" as const, actions: [{ action: "draft_email", params: {} }] }
  expect((await executeRule({ rule: act, record: invoice, eventId: "e3", ctx })).reason).toBe("act_not_allowed")
})

it("registra duration_ms e erro no run quando o executor falha", async () => { ... })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-execute.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar a execução**

Ordem: `matchDefinition` → `claimRun` (duplicado sai) → `countRunsToday` contra
`rule.dailyLimit` → se `mode = "suggest"`, `insertSuggestion` por ação + `finishRun`;
se `mode = "act"`, só permite `tag_entity`, `add_comment`, `notify_user`,
`assign_ticket` (os demais → `act_not_allowed`), chama `EXECUTORS[action]` e
`finishRun` com resultado ou erro. `duration_ms` medido com `Date.now()`.
Nunca lança: erro vira `kind: "failed"` + log.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-execute.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/execute.ts tests/unit/automations-execute.test.ts
git commit -m "feat(automacoes): execucao com idempotencia e limite diario"
```

---

### Task 9: Compilação por IA (rota)

**Files:**

- Create: `supabase/migrations/0081_automation_usage.sql`
- Create: `src/lib/ai/automation-compile.ts`
- Create: `src/app/api/ai/automacoes/compilar/route.ts`
- Modify: `src/server/ai/usage.ts` (aceitar `purpose: "automation"`)
- Create: `tests/unit/automations-compile-route.test.ts`

**Interfaces:**

- Consumes: `automationDefinitionSchema`, `describeDefinition`, `AUTOMATION_FIELDS`
  (Task 2); `readJsonBody`, `rateLimitResponse`, `fail` de
  `src/server/ai/assistant/http.ts`; `isAutomationsEnabled` (Task 4);
  `getChatModel` (`src/server/ai/model.ts`); `checkAiBudget`, `recordAiUsage`
  (`src/server/ai/usage.ts`).
- Produces:
  - `compileRequestSchema: z.ZodType<{ text: string; scope: "tenant" | "user" }>`
  - `compileDefinition(input: { text: string; scope: "tenant" | "user"; locale: Locale }): Promise<{ definition: AutomationDefinition; canonical: string; explanation: string }>`
  - `POST(request: Request): Promise<Response>` — 200 `{ definition, canonical, explanation }`

- [ ] **Step 1: Abrir o enum de propósito de uso de IA**

Antes de qualquer código, `assistant_usage.purpose` precisa aceitar `automation`
(o check atual tem `copilot`, `entity_assistant`, `briefing`, `seo`):

```sql
-- supabase/migrations/0081_automation_usage.sql
alter table public.assistant_usage
  drop constraint assistant_usage_purpose_check;
alter table public.assistant_usage
  add constraint assistant_usage_purpose_check
  check (purpose in ('copilot', 'entity_assistant', 'briefing', 'seo', 'automation'));
```

Run: `npm run db:reset && npm run db:types`
Esperado: aplica sem erro; tipos atualizados. Ajuste o tipo `purpose` em
`src/server/ai/usage.ts` para incluir `"automation"`.

- [ ] **Step 2: Escrever o teste da rota que falha**

Copie o esqueleto de `tests/unit/assistant-hoje-route.test.ts` (mocks de `@/lib/auth`,
`@/lib/tenant`, `@/lib/supabase/server`). Casos:

```ts
it("401 sem usuário", async () => { /* state.user = null */ })
it("403 sem empresa ativa", async () => { ... })
it("404 com automacoes desligadas", async () => { ... })
it("413 com texto acima de 2000 caracteres", async () => { ... })
it("429 quando o rate limit fecha", async () => { ... })
it("200 devolve canonical do servidor mesmo que o modelo invente texto", async () => {
  // modelo devolve definition válida; canonical contém a frase do describeDefinition
})
it("400 quando o modelo devolve definition inválida", async () => { ... })
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-compile-route.test.ts`
Esperado: FAIL.

- [ ] **Step 4: Implementar**

`compileDefinition` chama `generateText` com `getChatModel()` e
`Output.object({ schema })` (mesmo padrão de `src/server/ai/assistant/tenant/briefing.ts`),
passando o catálogo fechado (`AUTOMATION_TRIGGERS`, `AUTOMATION_FIELDS`,
`AUTOMATION_ACTIONS`) no prompt. Valida de novo com `automationDefinitionSchema`
(nunca confia no modelo), calcula `canonical = describeDefinition(def)` e
`explanation = canonical` (texto do servidor; sem números do modelo). A rota reusa
`readJsonBody` + `rateLimitResponse` de `src/server/ai/assistant/http.ts`, aplica
`checkAiBudget` e grava `recordAiUsage(purpose: "automation")`.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-compile-route.test.ts`
Esperado: PASS. Depois `npm run test:rls` — a migration nova não pode quebrar os
testes de isolamento.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0081_automation_usage.sql src/server/ai/usage.ts src/lib/ai/automation-compile.ts src/app/api/ai/automacoes/compilar/route.ts tests/unit/automations-compile-route.test.ts
git commit -m "feat(automacoes): compilacao de regra em linguagem natural"
```

---

### Task 10: Rota de simulação e ações de servidor

**Files:**

- Create: `src/app/api/ai/automacoes/[id]/simular/route.ts`
- Create: `src/server/actions/automations.ts`
- Create: `tests/unit/automations-simulate-route.test.ts`
- Create: `tests/unit/actions-automations.test.ts`

**Interfaces:**

- Consumes: `getRule`, `listRules`, `countActiveRules`, `resolveSuggestion`,
  `isAutomationsEnabled` (Task 4); `simulateRule` (Task 6); `AUTOMATION_LIMITS`,
  `automationDefinitionSchema`, `automationModeSchema` (Task 2).
- Produces:
  - `POST` da simulação — 200 `SimulationResult`; 404 regra inexistente/desligada
  - `type AutomationActionResult = { ok: true; id: string } | { ok: false; error: string }`
  - `saveAutomationRule(input: { id?: string; name: string; description: string; scope: "tenant" | "user"; definition: unknown; dailyLimit: number }): Promise<AutomationActionResult>`
  - `setAutomationStatus(input: { id: string; status: "active" | "paused" }): Promise<AutomationActionResult>`
  - `setAutomationMode(input: { id: string; mode: AutomationMode }): Promise<AutomationActionResult>` — owner/admin, só para ação reversível
  - `deleteAutomationRule(input: { id: string }): Promise<AutomationActionResult>`
  - `resolveAutomationSuggestion(input: { id: string; decision: "accepted" | "dismissed" }): Promise<AutomationActionResult>`

- [ ] **Step 1: Escrever os testes que falham**

Rota: 401/403/404, 200 com `scanned`/`matched`, e "não escreve nada".
Actions:

```ts
it("member não cria regra de escopo tenant", async () => {
  expect(await saveAutomationRule({ ...input, scope: "tenant" })).toEqual({ ok: false, error: "sem_permissao" })
})
it("member não liga modo act", async () => {
  // salvar com mode act pelo formulário é ignorado; a regra nasce 'suggest'
})
it("recusa além de 50 regras no tenant", async () => { /* countActiveRules.tenant = 50 */ })
it("recusa dailyLimit 0", async () => { ... })
it("resolve sugestão só uma vez", async () => { /* segunda chamada devolve erro */ })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-simulate-route.test.ts tests/unit/actions-automations.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar**

Rotas e actions seguem `src/server/actions/copilot-cards.ts` (validação Zod,
`getActionI18n`, `zodErrorMap`, `revalidatePath("/app/automacoes")`). Regras:
`mode` nunca vem do formulário (sempre `suggest`); `act` só por
`setAutomationMode` interno chamado quando o owner confirma, com checagem de papel no
servidor. `dailyLimit` com `z.number().int().min(1).max(200)`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-simulate-route.test.ts tests/unit/actions-automations.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/ai/automacoes/[id]/simular/route.ts" src/server/actions/automations.ts tests/unit/automations-simulate-route.test.ts tests/unit/actions-automations.test.ts
git commit -m "feat(automacoes): rota de simulacao e acoes de servidor"
```

---

### Task 11: Tela, navegação e textos

**Files:**

- Create: `src/app/app/automacoes/page.tsx`
- Create: `src/components/app/automations/rule-list.tsx`
- Create: `src/components/app/automations/rule-editor.tsx`
- Create: `src/components/app/automations/simulation-panel.tsx`
- Create: `src/components/app/automations/pending-suggestions.tsx`
- Modify: `src/components/app/nav-items.ts` (entrada `automations` com ícone `Sparkles`)
- Modify: `src/messages/pt-BR.json`, `src/messages/de-DE.json`, `src/messages/en.json`
  (namespace `automacoes` e `nav.items.automations`)
- Create: `tests/unit/automations-ui.test.tsx`

**Interfaces:**

- Consumes: as actions da Task 10; `describeDefinition` (Task 2); `getTranslations`
  (padrão de `src/app/app/assistente/page.tsx`).

- [ ] **Step 1: Escrever o teste que falha**

```tsx
it("a lista mostra a frase canônica, não o JSON", () => {
  render(<RuleList rules={[ruleWithDefinition]} />)
  expect(screen.getByText(/Fatura vencida/i)).toBeInTheDocument()
  expect(screen.queryByText(/"trigger"/)).not.toBeInTheDocument()
})

it("o editor avisa que a regra nasce sugerindo", () => {
  render(<RuleEditor rule={null} canonical="..." />)
  expect(screen.getByText(/sugerir/i)).toBeInTheDocument()
})

it("simulação mostra o recorte de 30 dias e o aviso de truncado", () => {
  render(
    <SimulationPanel
      result={{
        scanned: 5000,
        matched: 12,
        truncated: true,
        days: 30,
        items: [],
      }}
    />,
  )
  expect(screen.getByText(/5000/)).toBeInTheDocument()
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-ui.test.tsx`
Esperado: FAIL.

- [ ] **Step 3: Implementar a tela**

`page.tsx` (server component): checa `isAutomationsEnabled`; desligado → `notFound()`.
Busca `listRules` e `listPendingSuggestions`; renderiza `RuleList`,
`PendingSuggestions` e o botão "Nova regra". O editor tem duas etapas visuais
("Descrever" → "Revisar"): texto livre, chamada à rota de compilação, e a regra
estruturada em campos separados (gatilho, condições, ações) editáveis por
formulário — nunca por texto. O painel de simulação mostra `scanned`, `matched`,
`truncated` e os até 5 exemplos com link canônico. Tudo com `getTranslations`.
Adicione `automations` em `NAV_ITEMS` logo depois de `campaigns` e a chave
`nav.items.automations` nos três JSON.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-ui.test.tsx`
Esperado: PASS.

- [ ] **Step 5: Rodar a bateria completa**

Run: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
Esperado: tudo PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/app/automacoes/page.tsx src/components/app/automations src/components/app/nav-items.ts src/messages/pt-BR.json src/messages/de-DE.json src/messages/en.json tests/unit/automations-ui.test.tsx
git commit -m "feat(automacoes): tela de regras, revisao e simulacao"
```

---

### Task 12: Varredura diária no cron existente

**Files:**

- Create: `src/server/automations/run-daily.ts`
- Modify: `src/app/api/cron/reminders/route.ts`
- Create: `tests/unit/automations-run-daily.test.ts`

**Interfaces:**

- Consumes: `collectCandidates`, `AutomationContext` (Task 5); `executeRule` (Task 8);
  `getRule`/`listRules` (Task 4).
- Produces: `runAutomations(client: SupabaseClient<Database>): Promise<{ rules: number; runs: number; errors: number }>`

- [ ] **Step 1: Escrever o teste que falha**

```ts
it("roda só regras ativas de gatilho daily e de tenant habilitado", async () => { ... })
it("uma regra com erro não impede as outras", async () => { ... })
it("usa eventId estável por dia (não duplica na reexecução do cron)", async () => { ... })
it("usa o dia no fuso do tenant, não UTC", async () => {
  // 2026-12-12T02:00Z em America/Sao_Paulo ainda é 2026-12-11
  expect(todayIso(new Date("2026-12-12T02:00:00Z"), "America/Sao_Paulo")).toBe("2026-12-11")
})
it("para ao atingir runsPerInstancePerDay", async () => { ... })
it("não roda quando AUTOMATIONS_ENABLED não é 'true'", async () => { ... })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/automations-run-daily.test.ts`
Esperado: FAIL.

- [ ] **Step 3: Implementar**

`runAutomations` usa o client admin (service role), conta os runs do dia e para ao
atingir `AUTOMATION_LIMITS.runsPerInstancePerDay` (o teto de 200 por tenant já é
aplicado em `executeRule`; este é o global). Percorre tenants com
`automation_settings.enabled = true`, e para cada regra ativa de gatilho de varredura
(`project.deadline_near`, `contract.expiring`, `lead.stalled`, `ticket.idle`,
`time.unbilled`, `daily.scan`, `task.overdue`, `invoice.overdue`, `invoice.due_soon`)
chama `collectCandidates` + `executeRule` com
`eventId = \`${rule.id}:${todayIso(ctx.now, tenantTimeZone)}\``— idempotente no dia.
Envolva cada regra em`try/catch`e conte`errors`. Ajuste o `Promise.all`de`src/app/api/cron/reminders/route.ts`para incluir`runAutomations(createAdminClient())`e devolver no JSON. **Não** mexa em`vercel.json` (o cron diário já existe; a Vercel
Hobby tem limite de crons).

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/automations-run-daily.test.ts`
Esperado: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/automations/run-daily.ts src/app/api/cron/reminders/route.ts tests/unit/automations-run-daily.test.ts
git commit -m "feat(automacoes): varredura diaria no cron de lembretes"
```

---

## Cobertura da spec

| Seção da spec                                        | Task      |
| ---------------------------------------------------- | --------- |
| Catálogo fechado de gatilhos/condições/ações         | 2         |
| Fluxo de criação (texto → revisão → salvar)          | 9, 10, 11 |
| Simulação de 30 dias, mesmo motor, limite de 5.000   | 6, 10     |
| Execução idempotente, evento e varredura             | 8, 12     |
| Log (`automation_runs`), sugestões pendentes         | 1, 4, 8   |
| Tabelas e RLS                                        | 1         |
| Limites, papéis e modo `act` só para ação reversível | 8, 10     |
| Kill switch em três níveis                           | 1, 4, 12  |
| Ações do catálogo (8)                                | 7         |
| Interface, navegação, três idiomas                   | 11        |

## O que fica fora, de propósito

- Gatilho de e-mail recebido (depende da caixa de entrada, que o Orbit não tem).
- Rotinas com horário próprio (fase 3 do Copiloto).
- Painel de pendências no drawer global (a v1 usa a página `/app/automacoes`).
- E2E completo: a tela é coberta por teste de componente; o fluxo ponta a ponta entra
  junto do E2E do Copiloto, quando houver ambiente local estável.
