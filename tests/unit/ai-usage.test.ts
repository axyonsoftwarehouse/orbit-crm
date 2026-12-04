import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const { loggerWarn, loggerError } = vi.hoisted(() => ({
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: loggerWarn, error: loggerError },
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("não deveria criar client")
  },
}))

import {
  BUDGET_BLOCKED_MESSAGE,
  checkAiBudget,
  extractCost,
  recordAiUsage,
  sumStepsCost,
} from "@/server/ai/usage"
import { MODEL_PRICES_USD_PER_MTOK } from "@/lib/ai/models"

type Mock = ReturnType<typeof createSupabaseMock>
const db = (mock: Mock) => mock.client as unknown as SupabaseClient<Database>

describe("extractCost", () => {
  beforeEach(() => {
    loggerWarn.mockReset()
  })

  it("usa o custo informado pelo OpenRouter", () => {
    expect(
      extractCost({
        model: "anthropic/claude-opus-5.5",
        inputTokens: 100,
        outputTokens: 50,
        providerMetadata: { openrouter: { usage: { cost: 0.0123 } } },
      }),
    ).toEqual({ costUsd: 0.0123, estimated: false })
  })

  it("estima pela tabela de preços quando não há metadata", () => {
    const result = extractCost({
      model: "anthropic/claude-opus-5.5",
      inputTokens: 1_000_000,
      outputTokens: 0,
    })
    expect(result).toEqual({
      costUsd: MODEL_PRICES_USD_PER_MTOK["anthropic/claude-opus-5.5"]!.input,
      estimated: true,
    })
  })

  it("modelo sem preço custa 0, estimado, com aviso", () => {
    expect(
      extractCost({
        model: "vendor/desconhecido",
        inputTokens: 1000,
        outputTokens: 1000,
      }),
    ).toEqual({ costUsd: 0, estimated: true })
    expect(loggerWarn).toHaveBeenCalled()
  })

  it("ignora custo negativo ou inválido na metadata", () => {
    const result = extractCost({
      model: "anthropic/claude-opus-5.5",
      inputTokens: 0,
      outputTokens: 0,
      providerMetadata: { openrouter: { usage: { cost: -1 } } },
    })
    expect(result.estimated).toBe(true)
    expect(result.costUsd).toBe(0)
  })
})

describe("sumStepsCost", () => {
  it("soma o custo dos passos quando todos informam", () => {
    expect(
      sumStepsCost([
        { providerMetadata: { openrouter: { usage: { cost: 0.01 } } } },
        { providerMetadata: { openrouter: { usage: { cost: 0.02 } } } },
      ]),
    ).toEqual({ openrouter: { usage: { cost: 0.03 } } })
  })

  it("devolve undefined se algum passo não informa o custo", () => {
    expect(
      sumStepsCost([
        { providerMetadata: { openrouter: { usage: { cost: 0.01 } } } },
        { providerMetadata: undefined },
      ]),
    ).toBeUndefined()
  })
})

describe("checkAiBudget", () => {
  function budgetMock(
    spent: unknown,
    budget: number | null = 30,
    rpcError: unknown = null,
    settingsError: unknown = null,
  ) {
    return createSupabaseMock(
      {
        assistant_settings: {
          data:
            budget === null || settingsError
              ? null
              : { monthly_budget_usd: budget },
          error: settingsError,
        },
      },
      {
        assistant_month_cost: {
          data: rpcError ? null : spent,
          error: rpcError,
        },
      },
    )
  }

  beforeEach(() => {
    loggerError.mockReset()
  })

  it("ok abaixo de 80%", async () => {
    await expect(checkAiBudget("t1", db(budgetMock(23.99)))).resolves.toEqual({
      state: "ok",
      spentUsd: 23.99,
      budgetUsd: 30,
    })
  })

  it("warn a partir de 80%", async () => {
    const status = await checkAiBudget("t1", db(budgetMock(24)))
    expect(status.state).toBe("warn")
  })

  it("blocked a partir de 100%", async () => {
    const status = await checkAiBudget("t1", db(budgetMock(30)))
    expect(status.state).toBe("blocked")
  })

  it("sem linha de settings o teto é 30", async () => {
    const status = await checkAiBudget("t1", db(budgetMock("5.5", null)))
    expect(status).toEqual({ state: "ok", spentUsd: 5.5, budgetUsd: 30 })
  })

  it("erro na RPC bloqueia (falha fechado) e loga", async () => {
    const status = await checkAiBudget(
      "t1",
      db(budgetMock(0, 30, { message: "boom" })),
    )
    expect(status.state).toBe("blocked")
    expect(loggerError).toHaveBeenCalled()
  })

  it("erro ao ler os settings bloqueia (não cai no teto padrão) e loga", async () => {
    const status = await checkAiBudget(
      "t1",
      db(budgetMock(1, 30, null, { message: "permission denied" })),
    )
    expect(status).toEqual({ state: "blocked", spentUsd: 0, budgetUsd: 0 })
    expect(loggerError).toHaveBeenCalledWith(
      "db.assistant_settings.budget",
      expect.anything(),
    )
  })

  it("consulta a RPC com o tenant", async () => {
    const mock = budgetMock(1)
    await checkAiBudget("t1", db(mock))
    expect(mock.client.rpc).toHaveBeenCalledWith("assistant_month_cost", {
      p_tenant: "t1",
    })
  })
})

describe("recordAiUsage", () => {
  beforeEach(() => {
    loggerError.mockReset()
  })

  it("insere o uso com custo e estimativa", async () => {
    const mock = createSupabaseMock({
      assistant_usage: { data: null, error: null },
    })

    await recordAiUsage({
      supabase: db(mock),
      tenantId: "t1",
      userId: "u1",
      purpose: "copilot",
      threadId: "th1",
      model: "anthropic/claude-opus-5.5",
      inputTokens: 100,
      outputTokens: 50,
      providerMetadata: { openrouter: { usage: { cost: 0.5 } } },
    })

    const calls = mock.callsFor("assistant_usage")[0]!
    expect(
      hasCall(calls, "insert", {
        tenant_id: "t1",
        user_id: "u1",
        purpose: "copilot",
        thread_id: "th1",
        model: "anthropic/claude-opus-5.5",
        input_tokens: 100,
        output_tokens: 50,
        cost_usd: 0.5,
        cost_estimated: false,
      }),
    ).toBe(true)
  })

  it("normaliza tokens negativos/ausentes para 0 e thread para null", async () => {
    const mock = createSupabaseMock({
      assistant_usage: { data: null, error: null },
    })

    await recordAiUsage({
      supabase: db(mock),
      tenantId: "t1",
      userId: null,
      purpose: "seo",
      model: "vendor/x",
      inputTokens: -5,
    })

    const calls = mock.callsFor("assistant_usage")[0]!
    expect(
      hasCall(calls, "insert", {
        tenant_id: "t1",
        user_id: null,
        purpose: "seo",
        thread_id: null,
        model: "vendor/x",
        input_tokens: 0,
        output_tokens: 0,
        cost_usd: 0,
        cost_estimated: true,
      }),
    ).toBe(true)
  })

  it("não lança quando o insert falha", async () => {
    const mock = createSupabaseMock({
      assistant_usage: { data: null, error: { message: "boom" } },
    })

    await expect(
      recordAiUsage({
        supabase: db(mock),
        tenantId: "t1",
        userId: "u1",
        purpose: "briefing",
        model: "anthropic/claude-opus-5.5",
      }),
    ).resolves.toBeUndefined()
    expect(loggerError).toHaveBeenCalled()
  })

  it("não lança quando o client lança", async () => {
    await expect(
      recordAiUsage({
        supabase: {
          from: () => {
            throw new Error("down")
          },
        } as unknown as SupabaseClient<Database>,
        tenantId: "t1",
        userId: "u1",
        purpose: "briefing",
        model: "anthropic/claude-opus-5.5",
      }),
    ).resolves.toBeUndefined()
  })
})

describe("BUDGET_BLOCKED_MESSAGE", () => {
  it("é a mensagem acordada", () => {
    expect(BUDGET_BLOCKED_MESSAGE).toBe(
      "O limite mensal do assistente foi atingido.",
    )
  })
})
