# Assistente do tenant — fase 1 (Hoje) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o cartão "Hoje" do assistente do tenant: sinais determinísticos por usuário, resumo opcional com IA, cache diário no Supabase, fallback sem IA e ligamento por tenant.

**Architecture:** A coleta de sinais usa queries server-side sob RLS. A IA recebe apenas os sinais já filtrados e devolve um objeto validado por Zod; o servidor enriquece com título, fatos e URL canônicos e rejeita números inventados. O resultado é cacheado em `assistant_briefings` por usuário/dia, com fallback persistido quando a IA está desligada ou falha.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript, Supabase/Postgres com RLS, AI SDK v7 (`generateText` + `Output.object`), OpenRouter via `getChatModel()`, Vitest, Zod.

**Spec:** `docs/superpowers/specs/2026-12-01-assistente-do-tenant-design.md`

## Global Constraints

- Toda chamada de IA passa por `getChatModel()` em `src/server/ai/model.ts` (ZDR / `data_collection: "deny"`).
- O caminho do usuário usa o client SSR (`src/lib/supabase/server.ts`); service role só em cron, e a fase 1 não tem cron.
- Toda tabela nova tem `tenant_id`, RLS e grant explícito; member lê settings, mas só owner/admin altera.
- O recurso só existe com `ASSISTANT_TENANT_ENABLED=true` **e** `assistant_settings.enabled=true` no tenant.
- Nenhuma escrita em tabela de negócio na fase 1; só `assistant_briefings` e `assistant_feedback`.
- `OPENROUTER_API_KEY` é opcional: sem ela, o cartão mostra o fallback determinístico.
- Idioma das respostas e da UI: português do Brasil.
- Antes de concluir: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` passando; `npm run test:rls` no Supabase local ou CI.
- Commits em português, no padrão `tipo: descrição`, com arquivos adicionados explicitamente (nunca `git add .`).

## Review Focus

Os cinco casos abaixo não podem escapar; cada um tem teste na tarefa indicada.

- **Member abrindo o dashboard não pode ver sinal financeiro** (fatura/contrato) nem ticket/lead de outra pessoa. Teste na Tarefa 4.
- **Cache hit não pode consumir cota**; só geração/regeneração consome. Teste na Tarefa 7.
- **Texto da IA com número fora dos fatos não pode chegar à tela.** Teste na Tarefa 5.
- **IA desligada ou com erro precisa renderizar o top 5 determinístico**, não uma tela vazia. Teste na Tarefa 7.
- **Item dispensado não pode voltar na regeneração nem no reload.** Teste nas Tarefas 6, 7 e 8.

---

### Task 1: Flag global do assistente

**Files:**

- Modify: `src/lib/env.ts`
- Modify: `.env.example`
- Modify: `AGENTS.md`
- Test: `tests/unit/env.test.ts`

**Interfaces:**

- Consumes: `booleanEnv` já existente em `src/lib/env.ts`.
- Produces: `assistantGlobalEnabled(): boolean`.

- [ ] **Step 1: Escrever os testes que falham**

Adicione `ASSISTANT_TENANT_ENABLED` ao array `KEYS` de `tests/unit/env.test.ts` e estes casos:

```ts
async function loadEnvModule() {
  vi.resetModules()
  return import("@/lib/env")
}

it("assistantGlobalEnabled é false por padrão", async () => {
  delete process.env.ASSISTANT_TENANT_ENABLED
  const { assistantGlobalEnabled } = await loadEnvModule()
  expect(assistantGlobalEnabled()).toBe(false)
})

it("assistantGlobalEnabled é true com ASSISTANT_TENANT_ENABLED=true", async () => {
  process.env.ASSISTANT_TENANT_ENABLED = "true"
  const { assistantGlobalEnabled } = await loadEnvModule()
  expect(assistantGlobalEnabled()).toBe(true)
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/env.test.ts -t "assistantGlobalEnabled"`
Expected: FAIL porque `assistantGlobalEnabled` não existe.

- [ ] **Step 3: Implementar**

Em `src/lib/env.ts`, adicione ao schema:

```ts
ASSISTANT_TENANT_ENABLED: booleanEnv,
```

E exporte:

```ts
export function assistantGlobalEnabled(): boolean {
  return env().ASSISTANT_TENANT_ENABLED === "true"
}
```

Em `.env.example`, adicione depois do bloco de IA:

```env
# Liga o assistente do tenant. O flag por tenant fica em assistant_settings.
ASSISTANT_TENANT_ENABLED=false
```

Em `AGENTS.md`, inclua `ASSISTANT_TENANT_ENABLED` na lista de variáveis de ambiente.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/env.test.ts -t "assistantGlobalEnabled"`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/env.ts .env.example AGENTS.md tests/unit/env.test.ts
git commit -m "feat: adiciona flag global do assistente do tenant"
```

---

### Task 2: Schema, RLS e tipos

**Files:**

- Create: `supabase/migrations/0069_assistant.sql`
- Create: `tests/rls/assistant.test.ts`
- Modify: `src/lib/database.types.ts` (regerar)

**Interfaces:**

- Produces: tabelas `assistant_settings`, `assistant_briefings`, `assistant_feedback` e os tipos gerados em `Database`.

- [ ] **Step 1: Escrever o teste de RLS que falha**

Crie `tests/rls/assistant.test.ts` no mesmo formato de `tests/rls/isolation.test.ts` (carrega `.env.local`, `describe.runIf(hasEnv)`, `beforeAll`/`afterAll`). Crie dois tenants, um owner e um member no tenant A, um owner no tenant B, e insira via `admin`:

- `assistant_settings` para A (`enabled: true`) e B;
- um briefing para o owner A, um para o member A e um para o owner B, com `payload: { summary: "Resumo", items: [] }` e `source: "ai"`;
- um feedback para o owner A e um para o member A.

Depois de autenticar os clients, os testes devem afirmar:

```ts
it("member lê o settings do próprio tenant", async () => {
  const { data } = await memberA
    .from("assistant_settings")
    .select("tenant_id, enabled")
    .eq("tenant_id", tenantA)
  expect(data).toEqual([{ tenant_id: tenantA, enabled: true }])
})

it("member não atualiza settings", async () => {
  const { data } = await memberA
    .from("assistant_settings")
    .update({ enabled: false })
    .eq("tenant_id", tenantA)
    .select("tenant_id")
  expect(data).toEqual([])
  const { data: row } = await admin
    .from("assistant_settings")
    .select("enabled")
    .eq("tenant_id", tenantA)
    .single()
  expect(row?.enabled).toBe(true)
})

it("owner atualiza settings do próprio tenant", async () => {
  const { data } = await ownerA
    .from("assistant_settings")
    .update({ enabled: false })
    .eq("tenant_id", tenantA)
    .select("tenant_id, enabled")
  expect(data).toEqual([{ tenant_id: tenantA, enabled: false }])
})

it("owner lê só o briefing do próprio usuário", async () => {
  const { data } = await ownerA.from("assistant_briefings").select("id")
  expect(data?.map((row) => row.id)).toEqual([briefingOwnerA])
})

it("owner não lê briefing de outro usuário nem de outro tenant", async () => {
  const otherUser = await ownerA
    .from("assistant_briefings")
    .select("id")
    .eq("id", briefingMemberA)
  const otherTenant = await ownerA
    .from("assistant_briefings")
    .select("id")
    .eq("id", briefingOwnerB)
  expect(otherUser.data).toEqual([])
  expect(otherTenant.data).toEqual([])
})

it("feedback é visível só para o próprio usuário", async () => {
  const { data } = await ownerA.from("assistant_feedback").select("id")
  expect(data?.map((row) => row.id)).toEqual([feedbackOwnerA])
})

it("member não insere feedback em nome de outro usuário", async () => {
  const { error } = await memberA.from("assistant_feedback").insert({
    tenant_id: tenantA,
    user_id: ownerAId,
    briefing_id: briefingOwnerA,
    action: "viewed",
  })
  expect(error).not.toBeNull()
})

it("member não insere feedback em briefing de outro usuário", async () => {
  const { error } = await memberA.from("assistant_feedback").insert({
    tenant_id: tenantA,
    user_id: memberAId,
    briefing_id: briefingOwnerA,
    action: "viewed",
  })
  expect(error).not.toBeNull()
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run --config vitest.rls.config.mts tests/rls/assistant.test.ts`
Expected: FAIL com "relation assistant_settings does not exist" (ou equivalente).

- [ ] **Step 3: Criar a migration**

Crie `supabase/migrations/0069_assistant.sql` com:

```sql
-- Orbit CRM — Assistente do tenant: fase 1 (Hoje)

create table if not exists public.assistant_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  enabled boolean not null default false,
  briefing_enabled boolean not null default true,
  chat_enabled boolean not null default false,
  autonomy_enabled boolean not null default false,
  monthly_token_budget integer,
  daily_action_cap integer not null default 10,
  quiet_hours text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists assistant_settings_set_updated_at on public.assistant_settings;
create trigger assistant_settings_set_updated_at
  before update on public.assistant_settings
  for each row execute function public.set_updated_at();

create table if not exists public.assistant_briefings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  briefing_date date not null,
  payload jsonb not null,
  source text not null check (source in ('ai', 'fallback')),
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists assistant_briefings_day_key
  on public.assistant_briefings (tenant_id, user_id, briefing_date);
create index if not exists assistant_briefings_user_idx
  on public.assistant_briefings (user_id, briefing_date desc);

create table if not exists public.assistant_feedback (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  briefing_id uuid references public.assistant_briefings (id) on delete set null,
  item_key text,
  action text not null check (
    action in ('viewed', 'clicked', 'dismissed', 'regenerated', 'accepted', 'declined')
  ),
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists assistant_feedback_briefing_idx
  on public.assistant_feedback (briefing_id, action);
create index if not exists assistant_feedback_user_idx
  on public.assistant_feedback (user_id, created_at desc);

grant select, insert, update on public.assistant_settings to authenticated;
grant select, insert, update on public.assistant_briefings to authenticated;
grant select, insert on public.assistant_feedback to authenticated;
grant all on public.assistant_settings, public.assistant_briefings,
  public.assistant_feedback to service_role, postgres;

alter table public.assistant_settings enable row level security;
alter table public.assistant_briefings enable row level security;
alter table public.assistant_feedback enable row level security;

create policy "assistant_settings_select" on public.assistant_settings
  for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_super_admin());
create policy "assistant_settings_insert" on public.assistant_settings
  for insert to authenticated
  with check (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  );
create policy "assistant_settings_update" on public.assistant_settings
  for update to authenticated
  using (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  )
  with check (
    public.has_tenant_role(tenant_id, array['owner', 'admin'])
    or public.is_super_admin()
  );

create policy "assistant_briefings_select" on public.assistant_briefings
  for select to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_briefings_insert" on public.assistant_briefings
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_briefings_update" on public.assistant_briefings
  for update to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

create policy "assistant_feedback_select" on public.assistant_feedback
  for select to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id));
create policy "assistant_feedback_insert" on public.assistant_feedback
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_tenant_member(tenant_id)
    and (
      briefing_id is null
      or exists (
        select 1
        from public.assistant_briefings b
        where b.id = assistant_feedback.briefing_id
          and b.user_id = assistant_feedback.user_id
          and b.tenant_id = assistant_feedback.tenant_id
      )
    )
  );
```

- [ ] **Step 4: Aplicar a migration localmente**

Run: `npm run db:reset`
Expected: migrations aplicadas sem erro.

- [ ] **Step 5: Regerar os tipos**

Regere `src/lib/database.types.ts` com `npm run db:types` (remoto linkado) ou, com Supabase local, `npx supabase gen types typescript --local > src/lib/database.types.ts`. No PowerShell 5.1, use `... | Set-Content -Encoding utf8 src/lib/database.types.ts` para não gravar UTF-16. Confira que o arquivo começa com `export type Json =` e contém `assistant_briefings`.

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run --config vitest.rls.config.mts tests/rls/assistant.test.ts`
Expected: PASS. Se rodar no CI, é o `rls.yml` que executa.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0069_assistant.sql tests/rls/assistant.test.ts src/lib/database.types.ts
git commit -m "feat: adiciona schema e RLS do assistente do tenant"
```

---

### Task 3: Gate por tenant, action e tela de configuração

**Files:**

- Create: `src/server/queries/assistant-settings.ts`
- Create: `src/server/actions/assistant-settings.ts`
- Create: `src/app/app/configuracoes/assistant-settings-form.tsx`
- Modify: `src/app/app/configuracoes/page.tsx`
- Test: `tests/unit/assistant-settings.test.ts`

**Interfaces:**

- Consumes: `assistantGlobalEnabled()` (Task 1); `assistant_settings` (Task 2); `getActiveMembership()`, `getUser()`, `createClient()`.
- Produces:
  - `getAssistantSettings(tenantId, client?): Promise<AssistantSettings | null>`
  - `isAssistantEnabled(tenantId, client?): Promise<boolean>`
  - `updateAssistantEnabledAction(prev, formData): Promise<AssistantSettingsState>`

O toggle de super-admin em `/plataforma` fica fora desta fase; o super-admin usa SQL ou o mesmo upsert via service role. A UI desta tarefa é a de owner/admin em Configurações.

- [ ] **Step 1: Escrever os testes que falham**

Crie `tests/unit/assistant-settings.test.ts` cobrindo a query e a action:

```ts
it("isAssistantEnabled é false sem a flag global, sem consultar o banco", async () => {
  state.global = false
  const mock = createSupabaseMock()
  state.supabase = mock.client
  await expect(isAssistantEnabled("t1")).resolves.toBe(false)
  expect(mock.client.from).not.toHaveBeenCalled()
})

it("isAssistantEnabled é false sem linha ou com enabled=false", async () => {
  state.global = true
  const empty = createSupabaseMock({
    assistant_settings: { data: null, error: null },
  })
  state.supabase = empty.client
  await expect(isAssistantEnabled("t1", empty.client)).resolves.toBe(false)

  const disabled = createSupabaseMock({
    assistant_settings: { data: { enabled: false }, error: null },
  })
  await expect(isAssistantEnabled("t1", disabled.client)).resolves.toBe(false)
})

it("isAssistantEnabled é true com linha enabled=true", async () => {
  state.global = true
  const mock = createSupabaseMock({
    assistant_settings: { data: { enabled: true }, error: null },
  })
  await expect(isAssistantEnabled("t1", mock.client)).resolves.toBe(true)
})

it("member não altera; owner faz upsert", async () => {
  const mock = createSupabaseMock({
    assistant_settings: { data: null, error: null },
  })
  state.supabase = mock.client

  state.membership = { tenantId: "t1", role: "member" }
  expect(
    await updateAssistantEnabledAction(undefined, form({ enabled: "on" })),
  ).toEqual({ error: "Você não tem permissão para alterar o assistente." })

  state.membership = { tenantId: "t1", role: "owner" }
  const result = await updateAssistantEnabledAction(
    undefined,
    form({ enabled: "on" }),
  )
  expect(result).toEqual({ success: "Assistente ativado." })

  const calls = mock.callsFor("assistant_settings")[0]!
  expect(
    hasCall(
      calls,
      "upsert",
      {
        tenant_id: "t1",
        enabled: true,
        updated_by: "u1",
      },
      { onConflict: "tenant_id" },
    ),
  ).toBe(true)
})
```

Inclua também: sem membership ativa → erro; banco com erro → mensagem genérica; e `getAssistantSettings` filtrando `.eq("tenant_id", ...)` e mapeando snake_case para camelCase.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-settings.test.ts`
Expected: FAIL porque os módulos não existem.

- [ ] **Step 3: Implementar a query**

Em `src/server/queries/assistant-settings.ts`:

```ts
export type AssistantSettings = {
  tenantId: string
  enabled: boolean
  briefingEnabled: boolean
  chatEnabled: boolean
  autonomyEnabled: boolean
}

export async function getAssistantSettings(
  tenantId: string,
  client?: SupabaseClient<Database>,
): Promise<AssistantSettings | null>

export async function isAssistantEnabled(
  tenantId: string,
  client?: SupabaseClient<Database>,
): Promise<boolean>
```

`getAssistantSettings` seleciona `tenant_id, enabled, briefing_enabled, chat_enabled, autonomy_enabled`, filtra `.eq("tenant_id", tenantId)`, usa `.maybeSingle()` e devolve `null` em erro/ausência. `isAssistantEnabled` retorna `false` sem chamar o banco quando `assistantGlobalEnabled()` for `false`; caso contrário, devolve `(await getAssistantSettings(...))?.enabled === true`.

- [ ] **Step 4: Implementar a action**

Em `src/server/actions/assistant-settings.ts`:

```ts
"use server"

export type AssistantSettingsState =
  { error?: string; success?: string } | undefined

export async function updateAssistantEnabledAction(
  _prevState: AssistantSettingsState,
  formData: FormData,
): Promise<AssistantSettingsState>
```

Regras: sem membership → `"Nenhuma empresa ativa."`; papel fora de owner/admin → `"Você não tem permissão para alterar o assistente."`; `enabled = formData.get("enabled") === "on"`; `getUser()` para `updated_by`; `upsert` em `assistant_settings` com `onConflict: "tenant_id"`; erro via `dbError("assistant.settings", error)`; sucesso `"Assistente ativado."`/`"Assistente desativado."`; `revalidatePath("/app", "layout")` e `revalidatePath("/app/configuracoes")`.

- [ ] **Step 5: Implementar a tela**

Crie `assistant-settings-form.tsx` como client component com `useActionState` e `toast`, props `{ enabled, canManage, globalEnabled }`:

- `!globalEnabled` → texto "Assistente indisponível neste ambiente."
- `!canManage` → status "Ativado"/"Desativado" em modo leitura.
- caso contrário → checkbox `name="enabled"` com `defaultChecked={enabled}`, botão "Salvar" e o texto "O assistente resume tarefas, faturas, contratos, leads e tickets do tenant."

Em `src/app/app/configuracoes/page.tsx`:

```tsx
// TABS
{ key: "assistente", label: "Assistente" },

// condicional
) : tab === "assistente" ? (
  <AssistantContent tenantId={active.tenant.id} canManage={canManage} />
) : ...

async function AssistantContent({
  tenantId,
  canManage,
}: {
  tenantId: string
  canManage: boolean
}) {
  const settings = await getAssistantSettings(tenantId)
  return (
    <AssistantSettingsForm
      enabled={settings?.enabled ?? false}
      canManage={canManage}
      globalEnabled={assistantGlobalEnabled()}
    />
  )
}
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-settings.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/server/queries/assistant-settings.ts src/server/actions/assistant-settings.ts src/app/app/configuracoes/assistant-settings-form.tsx src/app/app/configuracoes/page.tsx tests/unit/assistant-settings.test.ts
git commit -m "feat: adiciona configuração do assistente por tenant"
```

---

### Task 4: Coleta de sinais do dia

**Files:**

- Create: `src/lib/ai/today.ts` (por enquanto só os tipos de sinal)
- Create: `src/server/ai/assistant/tenant/signals.ts`
- Test: `tests/unit/assistant-signals.test.ts`

**Interfaces:**

- Consumes: `SupabaseClient<Database>`, `Role`, `listOpenNextSteps`, `todayIso`/`addDaysIso`/`formatDate`/`formatMoney`, `formatNextStep`.
- Produces:
  - `TodaySignalKind` em `src/lib/ai/today.ts`
  - `TodaySignal` e `collectTodaySignals(input): Promise<TodaySignal[]>` em `signals.ts`
  - `SIGNAL_LIMIT = 12`

- [ ] **Step 1: Escrever os testes que falham**

Crie `tests/unit/assistant-signals.test.ts` usando `createSupabaseMock` e `hasCall`. Defina um helper `collect(supabase, role = "member", userId = "u1")` que chama `collectTodaySignals` com `tenantId: "t1"` e `today: "2026-12-01"`.

```ts
const TODAY = "2026-12-01"

it("member vê tarefas, projetos e tickets, mas não finanças", async () => {
  const mock = createSupabaseMock({
    tasks: { data: [taskRow()], error: null },
    project_members: { data: [{ project_id: "p1" }], error: null },
    projects: { data: [projectRow()], error: null },
    lead_activities: { data: [], error: null },
    tickets: { data: [ticketRow()], error: null },
    invoices: { data: [], error: null },
    contracts: { data: [], error: null },
  })

  const signals = await collectTodaySignals({
    supabase: mock.client,
    tenantId: "t1",
    userId: "u1",
    role: "member",
    today: TODAY,
  })

  expect(mock.callsFor("project_members")).toHaveLength(1)
  expect(mock.callsFor("invoices")).toHaveLength(0)
  expect(mock.callsFor("contracts")).toHaveLength(0)
  expect(signals).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "task", url: "/app/tarefas/task-1" }),
      expect.objectContaining({ kind: "ticket", url: "/app/tickets/ticket-1" }),
    ]),
  )
})

it("owner vê faturas e contratos e não consulta project_members", async () => {
  const mock = createSupabaseMock({})

  await collect(mock.client, "owner")

  expect(mock.callsFor("project_members")).toHaveLength(0)
  expect(mock.callsFor("invoices")).toHaveLength(1)
  expect(mock.callsFor("contracts")).toHaveLength(1)
})

it("ordena por severidade e limita a 12 sinais", async () => {
  const tasks = Array.from({ length: 20 }, (_, i) => ({
    id: `task-${i}`,
    name: `Tarefa ${i}`,
    status: 1,
    priority: 2,
    due_date: "2026-11-20",
    project: { name: "Site" },
  }))
  const mock = createSupabaseMock({ tasks: { data: tasks, error: null } })

  const signals = await collect(mock.client)

  expect(signals).toHaveLength(12)
  expect(signals[0]?.severity).toBeGreaterThanOrEqual(signals[1]?.severity ?? 0)
})

it("member só vê tickets atribuídos a ele ou sem responsável", async () => {
  const mock = createSupabaseMock({
    tickets: {
      data: [
        ticketRow({ assignee_id: "u1" }),
        ticketRow({ id: "ticket-3", assignee_id: null }),
      ],
      error: null,
    },
  })

  const signals = await collect(mock.client)

  expect(signals.map((s) => s.id)).toEqual([
    "ticket:ticket-1",
    "ticket:ticket-3",
  ])
  expect(
    hasCall(
      mock.callsFor("tickets")[0]!,
      "or",
      "assignee_id.eq.u1,assignee_id.is.null",
    ),
  ).toBe(true)
})
```

Cubra também: lead de outro responsável não entra para member; título/fatos/URL de cada tipo; nenhum dado → `[]`.

Decisão de escopo da fase 1: tickets entram; horas não faturadas e leads parados há mais de 7 dias ficam para a fase 2.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-signals.test.ts`
Expected: FAIL porque `collectTodaySignals` não existe.

- [ ] **Step 3: Implementar os tipos compartilhados**

Crie `src/lib/ai/today.ts`:

```ts
export const TODAY_SIGNAL_KINDS = [
  "task",
  "project",
  "invoice",
  "contract",
  "lead",
  "ticket",
] as const

export type TodaySignalKind = (typeof TODAY_SIGNAL_KINDS)[number]
```

- [ ] **Step 4: Implementar a coleta**

Em `src/server/ai/assistant/tenant/signals.ts`:

```ts
export const SIGNAL_LIMIT = 12
export const SIGNAL_ROW_LIMIT = 20

export type TodaySignal = {
  id: string
  kind: TodaySignalKind
  title: string
  facts: string[]
  severity: number
  url: string
}

export async function collectTodaySignals(input: {
  supabase: SupabaseClient<Database>
  tenantId: string
  userId: string
  role: Role
  today: string
}): Promise<TodaySignal[]>
```

Regras exatas:

- `isManager = role === "owner" || role === "admin"`.
- Tarefas: `.eq("tenant_id").eq("assignee_id", userId).neq("status", 5).not("due_date", "is", null).lte("due_date", addDaysIso(today, 7)).is("deleted_at", null).order("due_date").limit(SIGNAL_ROW_LIMIT)`; select `id, name, status, priority, due_date, project:projects(name)`.
- Projetos: para manager, query direta; para member, primeiro `project_members` com `tenant_id` e `user_id`, depois `.in("id", ids)` (se vazio, não consulta projetos). Filtro `deadline <= today + 7`, `status not in (4,5)`, `deleted_at is null`; select `id, name, status, deadline, progress, company:companies(name)`.
- Faturas (só manager): `.in("status", [1,3])`, `due_date <= today + 7`, `deleted_at is null`; select `id, formatted_number, status, total, currency, due_date, company:companies(name)`.
- Contratos (só manager): `.eq("status", 1)`, `end_date <= today + 30`, `deleted_at is null`; select `id, title, status, value, end_date`.
- Leads: `listOpenNextSteps(tenantId, { untilIso: endOfTodayUtc(), client: supabase })`; para member, filtre `owner_id === userId`; use `id`, `lead_id`, `lead_name`, `next_step_at`, `next_step_note`.
- Tickets: `.in("status", [1,2,3])`, `.lt("updated_at", `${addDaysIso(today, -3)}T00:00:00.000Z`)`, `deleted_at is null`; para member, `.or(`assignee_id.eq.${userId},assignee_id.is.null`)`; select `id, formatted_number, subject, status, priority, updated_at, assignee_id`.
- Mapeamento:
  - tarefa → `id: "task:" + id`, `title: "Tarefa: " + name`, facts `["Vence em " + formatDate(due_date), "Projeto: " + (project?.name ?? "—"), "Status: " + TASK_STATUSES[status].label]`, url `/app/tarefas/<id>`; severidade `100 + min(diasAtraso,30)` se atrasada, `95` se hoje, `80 - dias` se futura.
  - projeto → `title: "Projeto: " + name`, facts `["Prazo: " + formatDate(deadline), "Progresso: " + progress + "%", "Cliente: " + (company?.name ?? "—")]`, url `/app/projetos/<id>`; severidade `90 + min(diasAtraso,20)` ou `75 - dias`.
  - fatura → `title: "Fatura " + formatted_number`, facts `["Vence em " + formatDate(due_date), "Total: " + formatMoney(total, currency), "Cliente: " + (company?.name ?? "—")]`, url `/app/faturas/<id>`; severidade `98 + min(diasAtraso,20)` ou `85 - dias`.
  - contrato → `title: "Contrato: " + title`, facts `["Termina em " + formatDate(end_date), "Valor: " + formatMoney(value)]`, url `/app/contratos/<id>`; severidade `70 - floor(dias/2)`.
  - lead → `title: "Próximo passo: " + lead_name`, facts `["Para " + formatNextStep(next_step_at), "Nota: " + (next_step_note ?? "sem nota")]`, url `/app/leads/<lead_id>`; severidade `88` se atrasado, `84` se hoje.
  - ticket → `title: "Ticket " + formatted_number + ": " + subject`, facts `["Status: " + TICKET_STATUSES[status].label, "Prioridade: " + TICKET_PRIORITIES[priority].label, "Sem atualização desde " + formatDate(updated_at)]`, url `/app/tickets/<id>`; severidade `60 + priority`.
- Ordene por `severity` desc, corte em `SIGNAL_LIMIT`, descarte linhas com erro de query.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-signals.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/ai/today.ts src/server/ai/assistant/tenant/signals.ts tests/unit/assistant-signals.test.ts
git commit -m "feat: coleta sinais do dia para o assistente"
```

---

### Task 5: Briefing com IA, fallback e guarda de números

**Files:**

- Modify: `src/lib/ai/today.ts` (schemas e tipos de briefing)
- Create: `src/server/ai/assistant/tenant/numbers.ts`
- Create: `src/server/ai/assistant/tenant/prompt.ts`
- Create: `src/server/ai/assistant/tenant/briefing.ts`
- Test: `tests/unit/assistant-numbers.test.ts`
- Test: `tests/unit/assistant-briefing.test.ts`

**Interfaces:**

- Consumes: `TodaySignal` (Task 4), `getChatModel()`, `generateText`/`Output` do AI SDK.
- Produces:
  - `todayModelSchema`, `todayBriefingSchema`, `todayRouteBodySchema`, `TodayBriefing`, `TodayBriefingResponse`
  - `hasNewNumbers(text, allowedTexts): boolean`
  - `buildFallbackBriefing(signals): TodayBriefing`
  - `sanitizeModelBriefing(model, signals): TodayBriefing`
  - `generateAiBriefing(input): Promise<{ briefing; model; inputTokens; outputTokens }>`

- [ ] **Step 1: Escrever os testes que falham**

`tests/unit/assistant-numbers.test.ts`:

```ts
it("aceita número que existe nos fatos", () => {
  expect(
    hasNewNumbers("A fatura de R$ 4.200,00 vence hoje", ["Total: R$ 4.200,00"]),
  ).toBe(false)
  expect(hasNewNumbers("Prazo em 2 dias", ["Vence em 2 dias"])).toBe(false)
  expect(hasNewNumbers("Atrasada em 2026-12-01", ["Vence em 2026-12-01"])).toBe(
    false,
  )
})

it("rejeita número novo", () => {
  expect(
    hasNewNumbers("A fatura de R$ 5.000,00 vence hoje", ["Total: R$ 4.200,00"]),
  ).toBe(true)
  expect(hasNewNumbers("Prazo em 3 dias", ["Vence em 2 dias"])).toBe(true)
  expect(hasNewNumbers("Atrasada em 2027-12-01", ["Vence em 2026-12-01"])).toBe(
    true,
  )
})
```

`tests/unit/assistant-briefing.test.ts`:

Defina no topo os helpers `signal(overrides)` (padrão: `kind: "task"`, `title: "Tarefa: Revisar"`, `facts: ["Vence em 2 dias"]`, `severity: 95`, `url: "/app/tarefas/task-1"`) e `signals(n)` (gera `n` sinais com ids `task:1`, `task:2`, ...).

```ts
it("fallback usa no máximo 5 sinais e não chama IA", () => {
  const briefing = buildFallbackBriefing(signals(8))
  expect(briefing.items).toHaveLength(5)
  expect(briefing.items[0]?.why).toBeTruthy()
})

it("sanitiza item desconhecido e número inventado", () => {
  const model = {
    summary: "Resumo",
    items: [
      {
        signalId: "task:1",
        why: "Atrasada em 9 dias",
        nextStep: "Cobrar o cliente",
      },
      { signalId: "unknown", why: "x", nextStep: "y" },
    ],
  }
  const briefing = sanitizeModelBriefing(model, [
    signal({ id: "task:1", facts: ["Vence em 2 dias"] }),
  ])
  expect(briefing.items).toHaveLength(1)
  expect(briefing.items[0]?.why).toBe(GENERIC_WHY)
})

it("gera com o modelo e valida a saída", async () => {
  modelState.model = new MockLanguageModelV4({
    doGenerate: textResult(
      JSON.stringify({
        summary: "Duas coisas pedem atenção.",
        items: [
          {
            signalId: "task:1",
            why: "Está atrasada.",
            nextStep: "Revisar com o cliente.",
          },
        ],
      }),
    ),
  })
  const result = await generateAiBriefing({
    signals: [signal({ id: "task:1" })],
    userName: "Ana",
    today: "2026-12-01",
  })
  expect(result.briefing.items[0]?.title).toBe("Tarefa: Revisar")
  expect(result.briefing.items[0]?.url).toBe("/app/tarefas/task-1")
  expect(result.model).toBe("anthropic/claude-haiku-5.5")
})
```

Cubra também: `summary` com número inventado vira genérico; lista vazia → fallback vazio; modelo sem itens válidos com sinais → fallback top 5; provedor lança → `generateAiBriefing` rejeita; prompt contém o ID do sinal e não contém a URL.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-numbers.test.ts tests/unit/assistant-briefing.test.ts`
Expected: FAIL porque os módulos não existem.

- [ ] **Step 3: Completar os tipos e schemas**

Em `src/lib/ai/today.ts`, adicione:

```ts
import { z } from "zod"

export const TODAY_BRIEFING_ITEM_LIMIT = 5

export const todayModelItemSchema = z.object({
  signalId: z.string().min(1),
  why: z.string().trim().min(1).max(300),
  nextStep: z.string().trim().min(1).max(300),
})
export const todayModelSchema = z.object({
  summary: z.string().trim().min(1).max(400),
  items: z.array(todayModelItemSchema).max(TODAY_BRIEFING_ITEM_LIMIT),
})

export const todayBriefingItemSchema = z.object({
  signalId: z.string().min(1),
  kind: z.enum(TODAY_SIGNAL_KINDS),
  title: z.string().min(1),
  facts: z.array(z.string()),
  why: z.string().min(1),
  nextStep: z.string().min(1),
  url: z.string().startsWith("/app/"),
})
export const todayBriefingSchema = z.object({
  summary: z.string(),
  items: z.array(todayBriefingItemSchema),
})

export const todayRouteBodySchema = z.object({
  regenerate: z.boolean().optional(),
})

export type TodayModel = z.infer<typeof todayModelSchema>
export type TodayBriefingItem = z.infer<typeof todayBriefingItemSchema>
export type TodayBriefing = z.infer<typeof todayBriefingSchema>
export type TodayBriefingSource = "ai" | "fallback"
export type TodayBriefingResponse = {
  briefingId: string | null
  summary: string
  items: TodayBriefingItem[]
  source: TodayBriefingSource
  generatedAt: string
}
```

- [ ] **Step 4: Implementar a guarda de números**

Em `numbers.ts`:

```ts
export function hasNewNumbers(text: string, allowedTexts: string[]): boolean
```

Extraia tokens com `/\d[\d.,]*/g`, normalize no formato pt-BR (`.` milhar, `,` decimal), converta para `number` e compare com o conjunto de números extraídos de `allowedTexts.join(" ")`. Texto sem números → `false`; número que não existe nos fatos → `true`.

- [ ] **Step 5: Implementar o prompt**

Em `prompt.ts`:

```ts
export function buildTodaySystemPrompt(input: {
  userName: string | null
  today: string
}): string

export function buildTodayUserPrompt(input: { signals: TodaySignal[] }): string
```

O system prompt deve dizer: pt-BR; escolher no máximo 5 sinais; usar apenas os fatos; não inventar números, nomes, datas ou URLs; `why` e `nextStep` qualitativos; responder no schema. O user prompt é um JSON com `hoje`, `usuario` e `sinais` (`id`, `kind`, `title`, `facts`, `severity`), sem URLs.

- [ ] **Step 6: Implementar fallback e sanitização**

Em `briefing.ts`, implemente `GENERIC_WHY`, `GENERIC_NEXT_STEP`, `buildFallbackBriefing` e `sanitizeModelBriefing` com as assinaturas abaixo.

`buildFallbackBriefing` usa os 5 primeiros sinais; `summary` = `"${n} itens pedem atenção hoje."` ou `"Nada urgente por aqui hoje."`. `sanitizeModelBriefing` descarta `signalId` desconhecido, corta em 5, troca `why`/`nextStep` por genéricos quando `hasNewNumbers` acusar, e troca o `summary` por genérico quando ele citar número fora dos fatos. Se a sanitização não sobrar nenhum item e houver sinais, devolva `buildFallbackBriefing(signals)`.

- [ ] **Step 7: Rodar fallback e sanitização**

Run: `npx vitest run tests/unit/assistant-briefing.test.ts -t "fallback|sanitiza"`
Expected: PASS.

- [ ] **Step 8: Implementar a geração com IA**

Ainda em `briefing.ts`, adicione:

```ts
export async function generateAiBriefing(input: {
  signals: TodaySignal[]
  userName: string | null
  today: string
}): Promise<{
  briefing: TodayBriefing
  model: string
  inputTokens: number
  outputTokens: number
}>
```

Ela chama:

```ts
const result = await generateText({
  model: getChatModel(),
  system: buildTodaySystemPrompt({
    userName: input.userName,
    today: input.today,
  }),
  prompt: buildTodayUserPrompt({ signals: input.signals }),
  output: Output.object({ schema: todayModelSchema }),
  maxOutputTokens: 800,
  maxRetries: 1,
})
```

Se `result.output` for nulo, lance erro. Devolva `model: env().OPENROUTER_MODEL`, `inputTokens: result.usage.inputTokens ?? 0`, `outputTokens: result.usage.outputTokens ?? 0`.

- [ ] **Step 9: Rodar a geração**

Run: `npx vitest run tests/unit/assistant-briefing.test.ts -t "gera com o modelo"`
Expected: PASS.

- [ ] **Step 10: Rodar a suíte da tarefa**

Run: `npx vitest run tests/unit/assistant-numbers.test.ts tests/unit/assistant-briefing.test.ts`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add src/lib/ai/today.ts src/server/ai/assistant/tenant/numbers.ts src/server/ai/assistant/tenant/prompt.ts src/server/ai/assistant/tenant/briefing.ts tests/unit/assistant-numbers.test.ts tests/unit/assistant-briefing.test.ts
git commit -m "feat: gera briefing do dia com guarda de dados"
```

---

### Task 6: Cache, feedback e rate limit

**Files:**

- Create: `src/server/queries/assistant-briefings.ts`
- Modify: `src/server/rate-limit.ts`
- Test: `tests/unit/assistant-briefings.test.ts`
- Modify: `tests/unit/rate-limit.test.ts`

**Interfaces:**

- Consumes: `assistant_briefings`/`assistant_feedback` (Task 2); `todayBriefingSchema`.
- Produces:
  - `type AssistantBriefingRow = { id: string; payload: TodayBriefing; source: TodayBriefingSource; generatedAt: string }`
  - `getCachedBriefing(input: { tenantId: string; userId: string; date: string; client?: SupabaseClient<Database> }): Promise<AssistantBriefingRow | null>`
  - `upsertBriefing(input: { tenantId: string; userId: string; date: string; payload: TodayBriefing; source: TodayBriefingSource; model: string | null; inputTokens: number; outputTokens: number; client?: SupabaseClient<Database> }): Promise<AssistantBriefingRow | null>`
  - `listDismissedItemKeys(input: { tenantId: string; userId: string; briefingId: string; client?: SupabaseClient<Database> }): Promise<string[]>`
  - `recordBriefingFeedback(input: { tenantId: string; userId: string; briefingId: string | null; itemKey: string | null; action: BriefingFeedbackAction; metadata?: Record<string, unknown>; client?: SupabaseClient<Database> }): Promise<void>`
  - `filterDismissed(briefing: TodayBriefing, keys: string[]): TodayBriefing`
  - `toBriefingResponse(row: AssistantBriefingRow | null, dismissed: string[]): TodayBriefingResponse | null`
  - `checkBriefingRateLimit(userId: string): Promise<AiRateLimitStatus>`

- [ ] **Step 1: Escrever os testes que falham**

Em `tests/unit/assistant-briefings.test.ts`, use `createSupabaseMock`:

```ts
it("getCachedBriefing filtra tenant, usuário e dia", async () => {
  const mock = createSupabaseMock({
    assistant_briefings: {
      data: {
        id: "b1",
        payload: { summary: "Resumo", items: [] },
        source: "ai",
        generated_at: "2026-12-01T12:00:00.000Z",
      },
      error: null,
    },
  })

  const row = await getCachedBriefing({
    tenantId: "t1",
    userId: "u1",
    date: "2026-12-01",
    client: mock.client,
  })

  expect(row).toMatchObject({ id: "b1", source: "ai" })
  const calls = mock.callsFor("assistant_briefings")[0]!
  expect(hasCall(calls, "eq", "tenant_id", "t1")).toBe(true)
  expect(hasCall(calls, "eq", "user_id", "u1")).toBe(true)
  expect(hasCall(calls, "eq", "briefing_date", "2026-12-01")).toBe(true)
})

it("payload inválido vira null", async () => {
  const mock = createSupabaseMock({
    assistant_briefings: {
      data: { id: "b1", payload: {}, source: "ai" },
      error: null,
    },
  })
  await expect(
    getCachedBriefing({
      tenantId: "t1",
      userId: "u1",
      date: "2026-12-01",
      client: mock.client,
    }),
  ).resolves.toBeNull()
})

it("upsert usa a chave do dia", async () => {
  const mock = createSupabaseMock({
    assistant_briefings: {
      data: {
        id: "b1",
        payload: { summary: "x", items: [] },
        source: "ai",
        generated_at: "...",
      },
      error: null,
    },
  })
  await upsertBriefing({
    tenantId: "t1",
    userId: "u1",
    date: "2026-12-01",
    payload: { summary: "x", items: [] },
    source: "ai",
    model: "m",
    inputTokens: 1,
    outputTokens: 2,
    client: mock.client,
  })
  const upsert = mock
    .callsFor("assistant_briefings")[0]!
    .find((call) => call.method === "upsert")
  expect(upsert?.args[1]).toEqual({
    onConflict: "tenant_id,user_id,briefing_date",
  })
})

it("filterDismissed remove os itens pelo signalId", () => {
  expect(
    filterDismissed(briefingWithTwoItems, ["task:1"]).items.map(
      (i) => i.signalId,
    ),
  ).toEqual(["task:2"])
})

it("listDismissedItemKeys devolve só as chaves não nulas", async () => {
  const mock = createSupabaseMock({
    assistant_feedback: {
      data: [{ item_key: "task:1" }, { item_key: null }],
      error: null,
    },
  })
  await expect(
    listDismissedItemKeys({
      tenantId: "t1",
      userId: "u1",
      briefingId: "b1",
      client: mock.client,
    }),
  ).resolves.toEqual(["task:1"])
})
```

Em `tests/unit/rate-limit.test.ts`, adicione:

```ts
it("checkBriefingRateLimit usa o bucket diário do usuário", async () => {
  rpcMock.mockResolvedValue({ data: true, error: null })
  await expect(checkBriefingRateLimit("u1")).resolves.toBe("allowed")
  expect(rpcMock).toHaveBeenCalledWith("check_rate_limit", {
    p_bucket: "ai:briefing:u1",
    p_limit: 5,
    p_window_seconds: 86400,
  })
})

it("checkBriefingRateLimit falha fechado", async () => {
  rpcMock.mockResolvedValue({ data: null, error: { message: "x" } })
  await expect(checkBriefingRateLimit("u1")).resolves.toBe("unavailable")
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-briefings.test.ts tests/unit/rate-limit.test.ts`
Expected: FAIL porque as funções não existem.

- [ ] **Step 3: Implementar as queries**

Em `assistant-briefings.ts`, defina os tipos e as funções acima. Regras:

- `getCachedBriefing`: select `id, payload, source, generated_at`; filtra tenant/user/date; `maybeSingle`; valida `payload` com `todayBriefingSchema.safeParse`; inválido → `logger.warn("assistant.briefing_invalid_payload", ...)` e `null`.
- `upsertBriefing`: `upsert` com `onConflict: "tenant_id,user_id,briefing_date"`, select `id, payload, source, generated_at`, `single`; erro → log e `null`.
- `listDismissedItemKeys`: select `item_key`, filtra tenant/user/briefing/action `dismissed`; devolve únicos não nulos.
- `recordBriefingFeedback`: insert com tenant/user/briefing/item/action/metadata; erro → log.
- `filterDismissed`: devolve `{ ...briefing, items: briefing.items.filter((item) => !keys.includes(item.signalId)) }`.
- `toBriefingResponse`: `null` se row null; senão `{ briefingId: row.id, ...row.payload, source: row.source, generatedAt: row.generatedAt }` já filtrado por `filterDismissed`.

- [ ] **Step 4: Implementar o rate limit**

Em `src/server/rate-limit.ts`:

```ts
const BRIEFING_DAILY_LIMIT = 5
const BRIEFING_WINDOW_SECONDS = 86_400

export async function checkBriefingRateLimit(
  userId: string,
): Promise<AiRateLimitStatus> {
  const allowed = await callRateLimit(
    `ai:briefing:${userId}`,
    BRIEFING_DAILY_LIMIT,
    BRIEFING_WINDOW_SECONDS,
  )
  if (allowed === null) return "unavailable"
  return allowed ? "allowed" : "limited"
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-briefings.test.ts tests/unit/rate-limit.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/server/queries/assistant-briefings.ts src/server/rate-limit.ts tests/unit/assistant-briefings.test.ts tests/unit/rate-limit.test.ts
git commit -m "feat: adiciona cache e limites do briefing"
```

---

### Task 7: Rota `POST /api/ai/hoje`

**Files:**

- Create: `src/app/api/ai/hoje/route.ts`
- Test: `tests/unit/assistant-hoje-route.test.ts`

**Interfaces:**

- Consumes: Tasks 3–6; `getUser`, `getProfile`, `getActiveMembership`, `createClient`, `todayIso`, `isAiConfigured`, `logger`.
- Produces: `POST(request: Request): Promise<Response>` com `TodayBriefingResponse`.

- [ ] **Step 1: Escrever os testes que falham**

Crie `tests/unit/assistant-hoje-route.test.ts` no padrão de `assistant-route.test.ts` (mocks hoisted, `vi.mock`). A tabela fixa o que cada teste afirma:

| Caso                            | Arrange                                                                | Assert                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Sem usuário                     | `getUser` → `null`                                                     | `401`, corpo `"Não autenticado."`                                                                          |
| Sem membership                  | `getActiveMembership` → `null`                                         | `403`, corpo `"Nenhuma empresa ativa."`                                                                    |
| Assistente desligado            | `isAssistantEnabled` → `false`                                         | `404`, corpo `"Assistente indisponível."`                                                                  |
| Corpo inválido                  | `POST("{")`                                                            | `400`, corpo `"Requisição inválida."`                                                                      |
| Corpo grande                    | string com 2.001 caracteres                                            | `413`, corpo `"Requisição muito longa."`                                                                   |
| Cache hit                       | `getCachedBriefing` → linha `source: "ai"`                             | `200`; `generateMock` e `rateLimitMock` não chamados; `body.briefingId === "b1"`                           |
| Regenerar                       | sem cache; `{ regenerate: true }`                                      | `200`; `generateMock` chamado; `upsertMock` com `source: "ai"`; `feedbackMock` com `action: "regenerated"` |
| Sem chave de IA                 | `isAiConfigured` → `false`                                             | `200`; `generateMock` não chamado; `upsertMock` com `source: "fallback"`                                   |
| Erro da IA sem cache            | `generateMock` rejeita                                                 | `200`; `upsertMock` com `source: "fallback"`; log `assistant.briefing_failed`                              |
| Erro da IA com cache de IA      | cache `source: "ai"` e `generateMock` rejeita                          | `200`; `body.briefingId === "b1"`; `upsertMock` não chamado                                                |
| Rate limit com cache            | linha em cache; `checkBriefingRateLimit` → `"limited"`                 | `200` com o cache; `generateMock` não chamado; sem 429                                                     |
| Rate limit sem cache            | `getCachedBriefing` → `null`; `"limited"`                              | `429`, corpo `"Limite de atualizações do dia atingido."`                                                   |
| Controle indisponível com cache | linha em cache; `"unavailable"`                                        | `200` com o cache; `generateMock` não chamado                                                              |
| Controle indisponível sem cache | `getCachedBriefing` → `null`; `"unavailable"`                          | `503`, corpo `"Assistente temporariamente indisponível."`                                                  |
| Sem sinais                      | `collectTodaySignals` → `[]`                                           | `200`; `generateMock` não chamado; `upsertMock` com `source: "fallback"`                                   |
| Fallback stale                  | cache `source: "fallback"`, `generatedAt` 16 min atrás, IA configurada | `generateMock` chamado                                                                                     |
| Itens dispensados               | cache com dois itens; `listDismissedItemKeys` → `["signal-1"]`         | `body.items` contém só `signal-2`                                                                          |

Para o cache hit, o teste é:

```ts
it("cache hit devolve o cache e não chama IA nem rate limit", async () => {
  getCachedBriefingMock.mockResolvedValue(cachedRow)
  const res = await POST(request({}))

  expect(res.status).toBe(200)
  expect(generateMock).not.toHaveBeenCalled()
  expect(rateLimitMock).not.toHaveBeenCalled()
  await expect(res.json()).resolves.toMatchObject({ briefingId: "b1" })
})
```

Para regenerar:

```ts
it("regenerar chama IA, grava source=ai e registra regenerated", async () => {
  const res = await POST(request({ regenerate: true }))

  expect(res.status).toBe(200)
  expect(generateMock).toHaveBeenCalledWith(
    expect.objectContaining({ userName: "Ana" }),
  )
  expect(upsertMock).toHaveBeenCalledWith(
    expect.objectContaining({ source: "ai" }),
  )
  expect(feedbackMock).toHaveBeenCalledWith(
    expect.objectContaining({ action: "regenerated" }),
  )
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-hoje-route.test.ts`
Expected: FAIL porque a rota não existe.

- [ ] **Step 3: Implementar a rota**

Em `src/app/api/ai/hoje/route.ts`:

```ts
export const maxDuration = 30
const MAX_BODY_CHARS = 2_000

export async function POST(request: Request): Promise<Response>
```

Fluxo exato:

1. `getUser()` → 401 `"Não autenticado."`.
2. `getActiveMembership()` → 403 `"Nenhuma empresa ativa."`.
3. `supabase = await createClient()`; `isAssistantEnabled(active.tenantId, supabase)` → 404 `"Assistente indisponível."`.
4. `request.text()`; se `raw.length > MAX_BODY_CHARS` → 413 `"Requisição muito longa."`.
5. `JSON.parse(raw || "{}")` e `todayRouteBodySchema.safeParse`; inválido → 400 `"Requisição inválida."`.
6. `today = todayIso()`; `cached = await getCachedBriefing({ tenantId, userId: user.id, date: today, client: supabase })`.
7. Se `cached && !regenerate && !(cached.source === "fallback" && isAiConfigured() && age > 15min)`, calcule `dismissed` para `cached.id` e devolva `toBriefingResponse(cached, dismissed)` com 200.
8. Se `checkBriefingRateLimit` retornar `limited`/`unavailable` e houver `cached`, devolva o cache (200) sem gerar; só retorne 429 `"Limite de atualizações do dia atingido."`/503 `"Assistente temporariamente indisponível."` quando não houver cache. Leitura de cache não consome cota.
9. `profile = await getProfile()`; `signals = await collectTodaySignals({ supabase, tenantId, userId: user.id, role: active.role, today })`.
10. Se `signals.length === 0`, `briefing = buildFallbackBriefing([])`, `source = "fallback"`, `usage = 0`; senão, se `isAiConfigured()`, tente `generateAiBriefing({ signals, userName: profile?.full_name ?? null, today })`; em erro, logue `assistant.briefing_failed`; se `cached?.source === "ai"`, devolva o cache imediatamente (sem upsert); senão, use fallback. Sem chave, fallback.
11. `row = await upsertBriefing({ tenantId, userId: user.id, date: today, payload: briefing, source, model, inputTokens, outputTokens, client: supabase })`; `briefingId = row?.id ?? cached?.id ?? null`; `generatedAt = row?.generatedAt ?? new Date().toISOString()`.
12. Se `regenerate`, `recordBriefingFeedback({ tenantId, userId: user.id, briefingId, itemKey: null, action: "regenerated", client: supabase })`.
13. `dismissed = briefingId ? await listDismissedItemKeys({ tenantId, userId: user.id, briefingId, client: supabase }) : []`.
14. Devolva `NextResponse.json({ briefingId, ...filterDismissed(briefing, dismissed), source, generatedAt })`.

Erros de banco na coleta/upsert não podem derrubar o cartão: logue e devolva fallback/200 quando possível.

Registre `assistant.briefing_generated` com `tenant_id`, `user_id`, `briefing_id`, `source`, `model`, `input_tokens`, `output_tokens` e `duration_ms`; `assistant.briefing_failed` com `tenant_id`, `user_id` e a mensagem do erro. Nunca logue conteúdo de cliente.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-hoje-route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/ai/hoje/route.ts tests/unit/assistant-hoje-route.test.ts
git commit -m "feat: adiciona rota do briefing Hoje"
```

---

### Task 8: Cartão no dashboard e feedback

**Files:**

- Create: `src/server/actions/assistant-feedback.ts`
- Create: `src/components/app/assistant/today-card.tsx`
- Create: `src/components/app/assistant/today-card-client.tsx`
- Modify: `src/app/app/page.tsx`
- Test: `tests/unit/assistant-feedback-action.test.ts`
- Test: `tests/unit/assistant-today-card.test.tsx`

**Interfaces:**

- Consumes: Tasks 4–7; `isAssistantEnabled`, `getCachedBriefing`, `listDismissedItemKeys`, `toBriefingResponse`, `collectTodaySignals`, `buildFallbackBriefing`.
- Produces:
  - `recordBriefingFeedbackAction(input): Promise<void>`
  - `TodayCard({ tenantId, userId, role })` (server)
  - `TodayCardClient({ initial })` (client)

- [ ] **Step 1: Escrever os testes que falham**

`tests/unit/assistant-feedback-action.test.ts`:

| Caso                                | Arrange                        | Assert                                                                                            |
| ----------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------- |
| Sem usuário                         | `getUser` → `null`             | `recordBriefingFeedback` não chamado                                                              |
| Sem membership                      | `getActiveMembership` → `null` | não chamado                                                                                       |
| Member grava `viewed`               | user `u1`, tenant `t1`         | chamado com `{ tenantId: "t1", userId: "u1", briefingId: "b1", itemKey: null, action: "viewed" }` |
| `clicked`/`dismissed` sem `itemKey` | `action: "clicked"`            | não chamado                                                                                       |
| Ação inválida                       | `action: "deleted"`            | não chamado                                                                                       |

`tests/unit/assistant-today-card.test.tsx`:

```tsx
it("renderiza o briefing inicial e dispensa um item", async () => {
  render(<TodayCardClient initial={briefingWithTwoItems} />)
  expect(screen.getByText("Fatura INV-104")).toBeInTheDocument()
  await userEvent.click(
    screen.getAllByRole("button", { name: "Dispensar" })[0]!,
  )
  expect(screen.queryByText("Fatura INV-104")).not.toBeInTheDocument()
  expect(recordMock).toHaveBeenCalledWith(
    expect.objectContaining({ action: "dismissed", itemKey: "signal-1" }),
  )
})

it("busca a rota quando não há cache", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(briefingWithTwoItems)),
  )
  render(<TodayCardClient initial={null} />)
  expect(await screen.findByText("Resumo do dia")).toBeInTheDocument()
  expect(fetch).toHaveBeenCalledWith(
    "/api/ai/hoje",
    expect.objectContaining({ method: "POST" }),
  )
})
```

Mock `@/server/actions/assistant-feedback` e `next/link` (renderize `<a>`) no teste do componente.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-feedback-action.test.ts tests/unit/assistant-today-card.test.tsx`
Expected: FAIL porque os módulos não existem.

- [ ] **Step 3: Implementar a action de feedback**

Em `src/server/actions/assistant-feedback.ts`:

```ts
"use server"

export async function recordBriefingFeedbackAction(input: {
  briefingId: string | null
  itemKey?: string
  action: "viewed" | "clicked" | "dismissed" | "regenerated"
}): Promise<void>
```

Regras: `getUser()`/`getActiveMembership()` ausentes → retorna; ação fora da lista → retorna; `clicked`/`dismissed` sem `itemKey` → retorna; chama `recordBriefingFeedback` com o client SSR. Nunca lança para o cliente.

- [ ] **Step 4: Implementar o cartão**

`today-card.tsx` (server):

```tsx
export async function TodayCard({
  tenantId,
  userId,
  role,
}: {
  tenantId: string
  userId: string
  role: Role
}) {
  const today = todayIso()
  const supabase = await createClient()
  const cached = await getCachedBriefing({
    tenantId,
    userId,
    date: today,
    client: supabase,
  })

  if (cached) {
    const dismissed = await listDismissedItemKeys({
      tenantId,
      userId,
      briefingId: cached.id,
      client: supabase,
    })
    return <TodayCardClient initial={toBriefingResponse(cached, dismissed)} />
  }

  let initial: TodayBriefingResponse | null = null
  try {
    const signals = await collectTodaySignals({
      supabase,
      tenantId,
      userId,
      role,
      today,
    })
    initial = {
      briefingId: null,
      ...buildFallbackBriefing(signals),
      source: "fallback",
      generatedAt: new Date().toISOString(),
    }
  } catch (error) {
    logger.warn("assistant.today_card_fallback_failed", {
      error: String(error),
    })
  }

  return <TodayCardClient initial={initial} />
}
```

`today-card-client.tsx` (client): recebe `initial`, renderiza resumo e itens; se `initial` for `null` ou `source === "fallback"`, chama `POST /api/ai/hoje` no mount com `{ regenerate: false }`; botão "Atualizar" chama `{ regenerate: true }`; "Dispensar" remove o item da lista e chama `recordBriefingFeedbackAction`; o link "Abrir" chama a action `clicked` (fire-and-forget). Quando houver `briefingId` e o cartão renderizar, registre `viewed` uma única vez por id. Enquanto carrega sem dados, mostra skeleton; em erro, mostra "Não foi possível carregar o Hoje agora." e um botão "Tentar de novo". Se `source === "fallback"`, mostre "Resumo automático indisponível; mostrando os itens prioritários.".

- [ ] **Step 5: Integrar no dashboard**

Em `src/app/app/page.tsx`, importe `TodayCard` e `isAssistantEnabled`. No `Promise.all` inicial, inclua:

```ts
const [user, openNextSteps, assistantEnabled] = await Promise.all([
  getUser(),
  listOpenNextSteps(tenantId, { untilIso: endOfTodayUtc(), client: supabase }),
  isAssistantEnabled(tenantId, supabase),
])
```

Renderize depois dos StatCards e antes do `NextStepsCard`:

```tsx
{
  assistantEnabled && user ? (
    <TodayCard tenantId={tenantId} userId={user.id} role={active.role} />
  ) : null
}
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-feedback-action.test.ts tests/unit/assistant-today-card.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/server/actions/assistant-feedback.ts src/components/app/assistant/today-card.tsx src/components/app/assistant/today-card-client.tsx src/app/app/page.tsx tests/unit/assistant-feedback-action.test.ts tests/unit/assistant-today-card.test.tsx
git commit -m "feat: adiciona cartão Hoje ao dashboard"
```

---

### Task 9: Verificação final da fase 1

**Files:**

- Modify: arquivos formatados, se necessário.

- [ ] **Step 1: Rodar format, lint, tipos e testes**

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
```

Expected: todos PASS. Se `format:check` falhar, rode `npm run format` e refaça o commit da tarefa afetada.

- [ ] **Step 2: Rodar o build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 3: Rodar os testes de RLS**

Com o Supabase local e as variáveis de `npx supabase status -o env` exportadas (ver `AGENTS.md > Testes`):

Run: `npm run test:rls`
Expected: PASS, incluindo `tests/rls/assistant.test.ts`.

- [ ] **Step 4: Verificação manual**

1. Em `.env.local`, defina `ASSISTANT_TENANT_ENABLED=true`.
2. Rode `npm run dev`.
3. Entre como owner/admin, abra **Configurações → Assistente** e ative.
4. Abra `/app` e confirme o cartão "Hoje" com até 5 itens.
5. Sem `OPENROUTER_API_KEY`, confirme o fallback e a mensagem de resumo indisponível.
6. Clique em "Dispensar" em um item, recarregue a página e confirme que ele não volta.
7. Desative em Configurações e confirme que o cartão some.

- [ ] **Step 5: Commit final, se houver alteração**

```bash
git add <arquivos alterados>
git commit -m "chore: verifica a fase 1 do assistente"
```

## Critérios de aceite cobertos

- Flag global + flag por tenant: Tarefas 1, 3 e 7.
- Owner/admin ligam e desligam; member lê e não altera: Tarefas 2, 3.
- Sinais por papel, sem finanças para member: Tarefa 4.
- Sem IA → fallback persistido; IA com erro → fallback/cache: Tarefa 7.
- Número inventado não chega à tela: Tarefa 5.
- Cache hit não consome cota; regeneração consome: Tarefa 7.
- Dispensar não volta no reload/regeneração: Tarefas 6, 7 e 8.
- Nenhuma escrita em tabela de negócio: só `assistant_briefings`/`assistant_feedback` nas Tarefas 6–8.
- RLS entre usuários/tenants: Tarefa 2.
- CI completo: Tarefa 9.
