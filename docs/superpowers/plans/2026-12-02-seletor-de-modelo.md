# Seletor de modelo dos assistentes — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar o modelo do cartão “Hoje” (DeepSeek), o default dos assistentes de entidade (Opus) e o modelo genérico do SEO (haiku), e permitir escolher entre DeepSeek, Sonnet 5.5 e Opus 5.5 no cartão do assistente.

**Architecture:** Uma allowlist compartilhada em `src/lib/ai/models.ts`; `getChatModel(purpose, model?)` resolve o modelo por finalidade e mantém o roteamento ZDR; o handler valida o modelo do corpo com Zod antes de chamar a IA; o `EntityAssistant` usa um select e um body function no `DefaultChatTransport` para que a escolha valha também nas continuações de tool call.

**Tech Stack:** Next.js 15, React 19, TypeScript, AI SDK v7 (`useChat`, `DefaultChatTransport`), OpenRouter, Vitest, Zod.

**Spec:** `docs/superpowers/specs/2026-12-02-seletor-de-modelo-design.md`

## Global Constraints

- Toda chamada de IA passa por `getChatModel()`/`PRIVACY_ROUTING` (`data_collection: "deny"`, `zdr: true`).
- O cliente só pode escolher um slug da allowlist; o servidor valida antes de gastar cota ou chamar o modelo.
- `OPENROUTER_MODEL` continua sendo o modelo do SEO e o fallback genérico.
- O “Hoje” não ganha seletor; usa `OPENROUTER_BRIEFING_MODEL`.
- Os assistentes de entidade usam `OPENROUTER_ASSISTANT_MODEL` como default; o select pode sobrescrever por conversa.
- A escolha não persiste ao recarregar; volta ao default.
- Sem migration, sem mudança de RLS, sem dependência nova, sem segredo novo.
- Português do Brasil nas labels e nos commits; arquivos adicionados explicitamente.
- Antes de concluir: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Review Focus

- **Slug arbitrário do cliente** deve retornar 400 e nunca chegar ao OpenRouter. Teste na Tarefa 2.
- **Modelo ausente** deve usar o default do assistente (Opus), não o modelo do SEO. Teste nas Tarefas 1 e 2.
- **Continuação de tool call** deve usar o modelo selecionado, não o inicial. Teste na Tarefa 3.
- **SEO** deve continuar em `OPENROUTER_MODEL` (haiku), sem herdar Opus. Teste na Tarefa 1.
- **Provider sem ZDR** deve falhar de forma controlada, sem trocar o modelo silenciosamente. Teste/revisão na Tarefa 1 e verificação manual.

---

### Task 1: Allowlist, env e resolução do modelo

**Files:**

- Create: `src/lib/ai/models.ts`
- Modify: `src/lib/env.ts`
- Modify: `src/server/ai/model.ts`
- Modify: `.env.example`
- Modify: `AGENTS.md`
- Test: `tests/unit/ai-model.test.ts`

**Interfaces:**

- Produces:
  - `ASSISTANT_MODELS`, `AssistantModelId`, `ASSISTANT_MODEL_IDS`, `DEFAULT_ASSISTANT_MODEL`, `DEFAULT_BRIEFING_MODEL`, `isAssistantModelId`
  - `type ChatPurpose = "assistant" | "briefing" | "seo"`
  - `getChatModel(purpose?: ChatPurpose, model?: string): LanguageModel`
  - `getAssistantModelId(): AssistantModelId`
  - `getBriefingModelId(): string`

- [ ] **Step 1: Escrever os testes que falham**

Atualize o mock de env em `tests/unit/ai-model.test.ts` para incluir
`OPENROUTER_ASSISTANT_MODEL` e `OPENROUTER_BRIEFING_MODEL` (estado mutável) e
adicione:

```ts
it("usa o modelo do briefing por default", () => {
  getChatModel("briefing")
  expect(chatMock).toHaveBeenCalledWith("deepseek/deepseek-v4.1-flash-1017", {
    provider: { data_collection: "deny", zdr: true },
  })
})

it("usa Opus como default do assistente", () => {
  getChatModel("assistant")
  expect(chatMock).toHaveBeenCalledWith(
    "anthropic/claude-opus-5.5",
    expect.anything(),
  )
})

it("aceita um slug explícito do assistente", () => {
  getChatModel("assistant", "anthropic/claude-sonnet-5.5")
  expect(chatMock).toHaveBeenCalledWith(
    "anthropic/claude-sonnet-5.5",
    expect.anything(),
  )
})

it("mantém o SEO em OPENROUTER_MODEL", () => {
  getChatModel("seo")
  expect(chatMock).toHaveBeenCalledWith("vendor/model-test", expect.anything())
})

it("cai no default quando o env do assistente não está na allowlist", () => {
  envState.assistantModel = "vendor/unknown"
  expect(getAssistantModelId()).toBe("anthropic/claude-opus-5.5")
})

it("respeita override válido do env do assistente e do briefing", () => {
  envState.assistantModel = "anthropic/claude-sonnet-5.5"
  envState.briefingModel = "deepseek/deepseek-v4.1-flash"
  expect(getAssistantModelId()).toBe("anthropic/claude-sonnet-5.5")
  expect(getBriefingModelId()).toBe("deepseek/deepseek-v4.1-flash")
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/ai-model.test.ts`
Expected: FAIL porque `getChatModel` não aceita finalidade/override e os helpers não existem.

- [ ] **Step 3: Criar a allowlist**

Crie `src/lib/ai/models.ts`:

```ts
export const ASSISTANT_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash-1017", label: "DeepSeek V4.1 Flash" },
  { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5" },
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5" },
] as const

export type AssistantModelId = (typeof ASSISTANT_MODELS)[number]["id"]

export const ASSISTANT_MODEL_IDS = ASSISTANT_MODELS.map(
  (model) => model.id,
) as [AssistantModelId, ...AssistantModelId[]]

export const DEFAULT_ASSISTANT_MODEL: AssistantModelId =
  "anthropic/claude-opus-5.5"
export const DEFAULT_BRIEFING_MODEL = "deepseek/deepseek-v4.1-flash-1017"

export function isAssistantModelId(
  value: string | undefined,
): value is AssistantModelId {
  return (
    Boolean(value) &&
    (ASSISTANT_MODEL_IDS as readonly string[]).includes(value!)
  )
}
```

- [ ] **Step 4: Adicionar as envs**

Em `src/lib/env.ts`:

```ts
OPENROUTER_MODEL: versionEnv("anthropic/claude-haiku-5.5"),
OPENROUTER_ASSISTANT_MODEL: optionalEnv,
OPENROUTER_BRIEFING_MODEL: optionalEnv,
```

Em `.env.example`, depois de `OPENROUTER_MODEL`:

```env
# Modelo do cartão Hoje (default DeepSeek V4.1 Flash 1017)
OPENROUTER_BRIEFING_MODEL=deepseek/deepseek-v4.1-flash-1017
# Modelo default dos assistentes de cliente/projeto/lead/ticket (default Opus 5.5)
OPENROUTER_ASSISTANT_MODEL=anthropic/claude-opus-5.5
```

Em `AGENTS.md`, inclua as duas variáveis na seção de ambiente.

- [ ] **Step 5: Implementar a resolução**

Em `src/server/ai/model.ts`:

```ts
import {
  ASSISTANT_MODEL_IDS,
  DEFAULT_ASSISTANT_MODEL,
  DEFAULT_BRIEFING_MODEL,
  isAssistantModelId,
  type AssistantModelId,
} from "@/lib/ai/models"

export type ChatPurpose = "assistant" | "briefing" | "seo"

export function getAssistantModelId(): AssistantModelId {
  const configured = env().OPENROUTER_ASSISTANT_MODEL
  return isAssistantModelId(configured) ? configured : DEFAULT_ASSISTANT_MODEL
}

export function getBriefingModelId(): string {
  return env().OPENROUTER_BRIEFING_MODEL ?? DEFAULT_BRIEFING_MODEL
}

export function getChatModel(
  purpose: ChatPurpose = "seo",
  model?: string,
): LanguageModel {
  const { OPENROUTER_API_KEY: apiKey, OPENROUTER_MODEL: defaultModel } = env()
  if (!apiKey) throw new AiError("OPENROUTER_API_KEY não configurada.")

  const slug =
    purpose === "assistant"
      ? (model ?? getAssistantModelId())
      : purpose === "briefing"
        ? getBriefingModelId()
        : defaultModel

  return createOpenRouter({ apiKey }).chat(slug, {
    provider: PRIVACY_ROUTING,
  })
}
```

`ASSISTANT_MODEL_IDS` não é necessário no model.ts; remova do import se não usar.

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run tests/unit/ai-model.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/ai/models.ts src/lib/env.ts src/server/ai/model.ts .env.example AGENTS.md tests/unit/ai-model.test.ts
git commit -m "feat: configura modelos por finalidade"
```

---

### Task 2: Handler, briefing e validação do modelo

**Files:**

- Modify: `src/server/ai/assistant/handler.ts`
- Modify: `src/server/ai/assistant/tenant/briefing.ts`
- Test: `tests/unit/assistant-route.test.ts`
- Test: `tests/unit/assistant-entity-routes.test.ts`
- Test: `tests/unit/assistant-briefing.test.ts`

**Interfaces:**

- Consumes: `ASSISTANT_MODEL_IDS`, `getChatModel(purpose, model?)`, `getBriefingModelId()`.
- Produces: corpo do assistente aceita `model?: AssistantModelId`; briefing usa `"briefing"`.

- [ ] **Step 1: Escrever os testes que falham**

Em `assistant-route.test.ts`, faça o mock de `getChatModel` registrar os argumentos:

```ts
getChatModel: (...args: unknown[]) => {
  state.modelCalls.push(args)
  return state.model
},
```

Adicione `modelCalls: [] as unknown[][]` ao `state` e limpe no `beforeEach`.
Adicione:

```ts
it("repassa o modelo escolhido ao provedor", async () => {
  const res = await POST(
    request({
      ...validBody,
      model: "anthropic/claude-opus-5.5",
    }),
  )

  expect(res.status).toBe(200)
  expect(state.modelCalls.at(-1)).toEqual([
    "assistant",
    "anthropic/claude-opus-5.5",
  ])
})

it("rejeita modelo fora da allowlist sem chamar a IA", async () => {
  const model = state.model as MockLanguageModelV4
  const res = await POST(request({ ...validBody, model: "vendor/evil" }))

  expect(res.status).toBe(400)
  expect(model.doStreamCalls).toHaveLength(0)
})
```

Em `assistant-entity-routes.test.ts`, adicione o mesmo registro de argumentos e
um caso com `model: "anthropic/claude-sonnet-5.5"` em uma das rotas, esperando
200 e o argumento.

Em `assistant-briefing.test.ts`, o mock de `@/server/ai/model` deve exportar
`getBriefingModelId: () => "deepseek/deepseek-v4.1-flash-1017"` e registrar a
finalidade:

```ts
getChatModel: (purpose?: string) => {
  modelState.purposes.push(purpose)
  modelState.calls += 1
  return modelState.model
},
```

Ajuste o teste de geração para esperar `result.model` igual a
`deepseek/deepseek-v4.1-flash-1017` e `modelState.purposes` contendo
`"briefing"`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/assistant-route.test.ts tests/unit/assistant-entity-routes.test.ts tests/unit/assistant-briefing.test.ts`
Expected: FAIL pelos argumentos/resultado de modelo.

- [ ] **Step 3: Validar o corpo do handler**

Em `src/server/ai/assistant/handler.ts`:

```ts
import { ASSISTANT_MODEL_IDS } from "@/lib/ai/models"

const parsed = z
  .object({
    [options.idField]: z.string().uuid(),
    messages: messagesSchema,
    model: z.enum(ASSISTANT_MODEL_IDS).optional(),
  })
  .safeParse(body)
```

E na chamada:

```ts
model: getChatModel("assistant", parsed.data.model),
```

O modelo inválido cai no `safeParse` e retorna 400 antes de resolver a entidade,
rate limit ou IA.

- [ ] **Step 4: Briefing com a finalidade certa**

Em `src/server/ai/assistant/tenant/briefing.ts`:

```ts
import { getBriefingModelId, getChatModel } from "@/server/ai/model"

model: getChatModel("briefing"),
// ...
model: getBriefingModelId(),
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/unit/assistant-route.test.ts tests/unit/assistant-entity-routes.test.ts tests/unit/assistant-briefing.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/server/ai/assistant/handler.ts src/server/ai/assistant/tenant/briefing.ts tests/unit/assistant-route.test.ts tests/unit/assistant-entity-routes.test.ts tests/unit/assistant-briefing.test.ts
git commit -m "feat: aceita modelo por conversa no assistente"
```

---

### Task 3: Seletor no cartão e default nas páginas

**Files:**

- Modify: `src/components/app/assistant/entity-assistant.tsx`
- Modify: `src/components/app/assistant/client-assistant.tsx`
- Modify: `src/app/app/clientes/[id]/page.tsx`
- Modify: `src/app/app/projetos/[id]/page.tsx`
- Modify: `src/app/app/leads/[id]/page.tsx`
- Modify: `src/app/app/tickets/[id]/page.tsx`
- Test: `tests/unit/entity-assistant-model.test.tsx`

**Interfaces:**

- Consumes: `ASSISTANT_MODELS`, `AssistantModelId`, `getAssistantModelId()`.
- Produces: `EntityAssistant`/`ClientAssistant` recebem `defaultModel`; o select envia o modelo no body de cada requisição.

- [ ] **Step 1: Escrever o teste que falha**

Crie `tests/unit/entity-assistant-model.test.tsx`. Mocke `@ai-sdk/react` para
capturar as opções do `useChat` e `ai` para capturar as opções do
`DefaultChatTransport`:

```tsx
const state = vi.hoisted(() => ({
  transport: null as { body?: unknown } | null,
  chat: null as Record<string, unknown> | null,
}))

vi.mock("@ai-sdk/react", () => ({
  useChat: (options: Record<string, unknown>) => {
    state.chat = options
    return {
      messages: [],
      status: "ready",
      error: null,
      sendMessage: vi.fn(),
      addToolOutput: vi.fn(),
      regenerate: vi.fn(),
    }
  },
}))

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>()
  return {
    ...actual,
    DefaultChatTransport: class {
      constructor(options: Record<string, unknown>) {
        state.transport = options
      }
    },
    lastAssistantMessageIsCompleteWithToolCalls: () => false,
  }
})
```

Teste:

```tsx
it("mostra os três modelos e usa a escolha no body", async () => {
  render(
    <EntityAssistant
      api="/api/ai/cliente"
      body={{ companyId: "c1" }}
      defaultModel="anthropic/claude-opus-5.5"
      enabled
      intro="Intro"
      placeholder="Pergunte"
    />,
  )

  const select = screen.getByLabelText("Modelo")
  expect(select).toHaveValue("anthropic/claude-opus-5.5")
  expect(
    screen.getByRole("option", { name: "DeepSeek V4.1 Flash" }),
  ).toBeInTheDocument()

  await userEvent.selectOptions(select, "deepseek/deepseek-v4.1-flash-1017")
  expect(select).toHaveValue("deepseek/deepseek-v4.1-flash-1017")

  const body = (state.transport?.body as () => Record<string, unknown>)()
  expect(body).toEqual({
    companyId: "c1",
    model: "deepseek/deepseek-v4.1-flash-1017",
  })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/entity-assistant-model.test.tsx`
Expected: FAIL porque o select/defaultModel/body function não existem.

- [ ] **Step 3: Implementar o seletor**

Em `entity-assistant.tsx`:

```tsx
import { ASSISTANT_MODELS, type AssistantModelId } from "@/lib/ai/models"

export function EntityAssistant({
  api,
  body,
  enabled,
  intro,
  placeholder,
  tasks,
  defaultModel,
}: {
  api: string
  body: Record<string, string>
  enabled: boolean
  intro: string
  placeholder: string
  tasks?: AssistantTaskContext
  defaultModel: AssistantModelId
}) {
  const [model, setModel] = useState<AssistantModelId>(defaultModel)
  const modelRef = useRef<AssistantModelId>(defaultModel)

  const { messages, ... } = useChat<AssistantUIMessage>({
    transport: new DefaultChatTransport({
      api,
      body: () => ({ ...body, model: modelRef.current }),
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  })

  function changeModel(next: AssistantModelId) {
    modelRef.current = next
    setModel(next)
  }
```

No `CardHeader`, deixe o título e o select na mesma linha:

```tsx
<CardHeader className="flex-row items-center justify-between gap-3">
  <CardTitle className="flex items-center gap-2 text-base">
    <Sparkles className="size-4" />
    Assistente
  </CardTitle>
  {enabled ? (
    <label className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">Modelo</span>
      <select
        aria-label="Modelo"
        value={model}
        disabled={busy}
        onChange={(event) =>
          changeModel(event.target.value as AssistantModelId)
        }
        className="border-input bg-background h-8 rounded-md border px-2 text-xs"
      >
        {ASSISTANT_MODELS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  ) : null}
</CardHeader>
```

- [ ] **Step 4: Passar o default**

`ClientAssistant` ganha `defaultModel: AssistantModelId` e repassa ao
`EntityAssistant`.

Nas quatro páginas, importe `getAssistantModelId` de `@/server/ai/model` e passe
`defaultModel={getAssistantModelId()}`:

- `src/app/app/clientes/[id]/page.tsx` (via `ClientAssistant`)
- `src/app/app/projetos/[id]/page.tsx`
- `src/app/app/leads/[id]/page.tsx`
- `src/app/app/tickets/[id]/page.tsx`

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run tests/unit/entity-assistant-model.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/app/assistant/entity-assistant.tsx src/components/app/assistant/client-assistant.tsx src/app/app/clientes/[id]/page.tsx src/app/app/projetos/[id]/page.tsx src/app/app/leads/[id]/page.tsx src/app/app/tickets/[id]/page.tsx tests/unit/entity-assistant-model.test.tsx
git commit -m "feat: adiciona seletor de modelo aos assistentes"
```

---

### Task 4: Verificação e documentação operacional

**Files:**

- Modify: `docs/checklist-producao.md` (se ainda não listar as envs)
- Modify: `docs/superpowers/specs/2026-12-02-seletor-de-modelo-design.md` (se o builder mudar alguma decisão)

- [ ] **Step 1: Rodar a suíte e os gates**

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Expected: todos PASS.

- [ ] **Step 2: Verificação manual**

Com `npm run dev`, abra um cliente/projeto/lead/ticket, troque o modelo no
select e envie uma mensagem. Confirme no DevTools que o body leva `model` e que
a conversa continua com o mesmo modelo após uma tool call. Repita uma vez com
cada um dos três modelos; confirme no log/rota que o provider aceitou.
O “Hoje” deve continuar sem select.

- [ ] **Step 3: Documentar o rollout**

Em `docs/checklist-producao.md`, adicione `OPENROUTER_BRIEFING_MODEL` e
`OPENROUTER_ASSISTANT_MODEL` com os defaults e a observação de que mudar exige
redeploy e que o modelo precisa de um provider ZDR.

- [ ] **Step 4: Formatar e commitar docs**

```bash
npx prettier --write docs/checklist-producao.md docs/superpowers/specs/2026-12-02-seletor-de-modelo-design.md docs/superpowers/plans/2026-12-02-seletor-de-modelo.md
git add docs/checklist-producao.md docs/superpowers/specs/2026-12-02-seletor-de-modelo-design.md docs/superpowers/plans/2026-12-02-seletor-de-modelo.md
git commit -m "docs: documenta os modelos do assistente"
```

## Critérios de aceite

- “Hoje” usa DeepSeek por default; SEO continua em `OPENROUTER_MODEL` (haiku).
- Assistentes de entidade usam Opus por default e permitem trocar para DeepSeek
  ou Sonnet na conversa.
- Modelo fora da allowlist retorna 400 e não chama IA.
- A escolha vale para a conversa e continuações de tool call; recarregar volta
  ao default.
- `format:check`, lint, typecheck, `npm test` e build passam.
