import { beforeEach, describe, expect, it, vi } from "vitest"
import { MockLanguageModelV4 } from "ai/test"
import type { SeoAuditResult } from "@/server/seo/audit"
import { textResult } from "./ai-test-utils"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

const modelState = vi.hoisted(() => ({
  model: null as unknown,
  missingKey: false,
}))
const budgetState = vi.hoisted(() => ({
  state: "ok" as "ok" | "warn" | "blocked",
}))
const { recordUsageMock } = vi.hoisted(() => ({ recordUsageMock: vi.fn() }))

vi.mock("@/server/ai/usage", () => ({
  checkAiBudget: async () => ({
    state: budgetState.state,
    spentUsd: 0,
    budgetUsd: 30,
  }),
  recordAiUsage: recordUsageMock,
}))

vi.mock("@/server/ai/model", async () => {
  class AiError extends Error {}
  return {
    AiError,
    getSeoModelId: () => "anthropic/claude-haiku-5.5",
    getChatModel: () => {
      if (modelState.missingKey) {
        throw new AiError("OPENROUTER_API_KEY não configurada.")
      }
      return modelState.model
    },
  }
})

import { generateSeoAiSummary, SeoAiError } from "@/server/seo/ai-summary"

function result(): SeoAuditResult {
  return {
    version: 1,
    url: "https://example.com",
    finalUrl: "https://example.com/",
    statusCode: 200,
    fetchedAt: new Date().toISOString(),
    responseTimeMs: 400,
    pageSizeBytes: 1000,
    checks: [
      {
        id: "title",
        category: "Conteúdo",
        label: "Título",
        severity: "major",
        status: "fail",
        message: "A página não possui título.",
      },
    ],
    summary: {
      score: 75,
      checksTotal: 1,
      passed: 0,
      warnings: 0,
      failed: 1,
      majorIssues: 1,
      moderateIssues: 0,
      minorIssues: 0,
      issuesTotal: 1,
    },
  }
}

const supabase = { tag: "ssr" } as unknown as SupabaseClient<Database>
const context = { supabase, tenantId: "t1", userId: "u1" }

describe("SEO AI summary", () => {
  beforeEach(() => {
    modelState.missingKey = false
    budgetState.state = "ok"
    recordUsageMock.mockReset()
    modelState.model = new MockLanguageModelV4({
      doGenerate: textResult("  Resumo gerado.  "),
    })
  })

  it("gera o resumo via OpenRouter", async () => {
    const model = modelState.model as MockLanguageModelV4

    await expect(generateSeoAiSummary(result(), context)).resolves.toBe(
      "Resumo gerado.",
    )
    const prompt = JSON.stringify(model.doGenerateCalls[0]?.prompt)
    expect(prompt).toContain("Score: 75/100")
    expect(prompt).toContain("A página não possui título.")
  })

  it("registra o uso como seo depois de gerar", async () => {
    await generateSeoAiSummary(result(), context)

    expect(recordUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        supabase,
        tenantId: "t1",
        userId: "u1",
        purpose: "seo",
        model: "anthropic/claude-haiku-5.5",
        inputTokens: 10,
        outputTokens: 5,
      }),
    )
  })

  it("teto mensal atingido → erro de IA indisponível, sem chamar o modelo", async () => {
    budgetState.state = "blocked"
    const model = modelState.model as MockLanguageModelV4

    await expect(generateSeoAiSummary(result(), context)).rejects.toThrow(
      new SeoAiError("O resumo com IA não está disponível no momento."),
    )
    expect(model.doGenerateCalls).toHaveLength(0)
    expect(recordUsageMock).not.toHaveBeenCalled()
  })

  it("sem chave lança SeoAiError com mensagem para o usuário, sem citar a variável", async () => {
    modelState.missingKey = true

    const error = await generateSeoAiSummary(result(), context).catch((e) => e)
    expect(error).toBeInstanceOf(SeoAiError)
    expect(error.message).toBe(
      "O resumo com IA não está disponível no momento.",
    )
    expect(error.message).not.toContain("OPENROUTER_API_KEY")
  })

  it("erro do provedor vira mensagem genérica", async () => {
    modelState.model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("upstream 500")
      },
    })

    await expect(generateSeoAiSummary(result(), context)).rejects.toThrow(
      new SeoAiError("O provedor de IA não conseguiu gerar o resumo."),
    )
  })

  it("texto vazio vira erro", async () => {
    modelState.model = new MockLanguageModelV4({
      doGenerate: textResult("  "),
    })

    await expect(generateSeoAiSummary(result(), context)).rejects.toThrow(
      new SeoAiError("O provedor de IA retornou um resumo vazio."),
    )
  })
})
