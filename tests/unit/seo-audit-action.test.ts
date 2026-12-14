import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({ supabase: null as unknown }))

vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => ({ tenantId: "t1", role: "admin" }),
}))
vi.mock("@/lib/auth", () => ({ getUser: async () => ({ id: "u1" }) }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`)
  },
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock("@/server/plan-limits", () => ({ checkPlanLimit: vi.fn() }))
vi.mock("@/server/seo/ai-summary", () => ({ generateSeoAiSummary: vi.fn() }))

const summary = {
  score: 77,
  checksTotal: 5,
  passed: 2,
  warnings: 2,
  failed: 1,
  majorIssues: 1,
  moderateIssues: 1,
  minorIssues: 1,
  issuesTotal: 3,
}
vi.mock("@/server/seo/audit", () => ({
  runSeoAudit: vi.fn(async () => ({
    version: 2,
    checks: [],
    summary,
    site: null,
    pageSpeed: [],
  })),
}))

import { runSeoAuditAction } from "@/server/actions/seo"
import { logger } from "@/lib/logger"

type Call = { method: string; args: unknown[] }

/** seo_audits: a checagem de "em andamento" usa gte; insert devolve a1. */
function auditsResult(options: { running?: unknown; updateError?: unknown }) {
  return (calls: Call[]) => {
    if (calls.some((c) => c.method === "gte")) {
      return { data: options.running ?? null, error: null }
    }
    if (calls.some((c) => c.method === "insert")) {
      return { data: { id: "a1" }, error: null }
    }
    const update = calls.find((c) => c.method === "update")
    if ((update?.args[0] as { status?: number })?.status === 2) {
      return { data: null, error: options.updateError ?? null }
    }
    return { data: null, error: null }
  }
}

function setup(options: { running?: unknown; updateError?: unknown } = {}) {
  const mock = createSupabaseMock({
    seo_sites: {
      data: { id: "s1", url: "https://example.com", check_interval_days: 0 },
      error: null,
    },
    seo_audits: auditsResult(options),
  })
  state.supabase = mock.client
  return mock
}

function updates(mock: ReturnType<typeof setup>) {
  return mock
    .callsFor("seo_audits")
    .flat()
    .filter((c) => c.method === "update")
    .map((c) => c.args[0] as Record<string, unknown>)
}

function form() {
  const data = new FormData()
  data.set("site_id", "s1")
  return data
}

describe("runSeoAuditAction", () => {
  beforeEach(() => vi.clearAllMocks())

  it("as colunas de seo_audits vêm do summary da página inicial", async () => {
    const mock = setup()
    await expect(runSeoAuditAction(form())).rejects.toThrow(
      "REDIRECT:/app/seo/s1",
    )

    const update = updates(mock).find((u) => u.status === 2)
    expect(update).toMatchObject({
      status: 2,
      score: 77,
      checks_total: 5,
      issues_total: 3,
      major_issues: 1,
      moderate_issues: 1,
      minor_issues: 1,
    })
    expect(updates(mock).some((u) => u.status === 3)).toBe(false)
  })

  it("erro ao gravar o resultado marca a auditoria como falha", async () => {
    const mock = setup({ updateError: { message: "invalid jsonb" } })
    await expect(runSeoAuditAction(form())).rejects.toThrow(
      "REDIRECT:/app/seo/s1",
    )

    const failed = updates(mock).find((u) => u.status === 3)
    expect(failed).toBeDefined()
    expect(failed?.error).toEqual(expect.any(String))
    expect(logger.error).toHaveBeenCalledWith("db.seo_audits.result", {
      error: "invalid jsonb",
    })
  })

  it("recusa nova auditoria com outra em andamento há menos de 10 min", async () => {
    const mock = setup({ running: { id: "a0" } })
    await expect(runSeoAuditAction(form())).rejects.toThrow(
      "REDIRECT:/app/seo/s1?error=running",
    )
    const calls = mock.callsFor("seo_audits").flat()
    expect(calls.some((c) => c.method === "insert")).toBe(false)
  })

  it("a checagem ignora auditorias em andamento com mais de 10 min", async () => {
    const before = Date.now()
    const mock = setup()
    await expect(runSeoAuditAction(form())).rejects.toThrow(
      "REDIRECT:/app/seo/s1",
    )
    const guard = mock
      .callsFor("seo_audits")
      .find((calls) => calls.some((c) => c.method === "gte"))!
    expect(guard).toContainEqual({ method: "eq", args: ["status", 1] })
    expect(guard).toContainEqual({ method: "eq", args: ["site_id", "s1"] })
    const gte = guard.find((c) => c.method === "gte")!
    expect(gte.args[0]).toBe("created_at")
    const cutoff = Date.parse(gte.args[1] as string)
    expect(before - cutoff).toBeGreaterThanOrEqual(10 * 60_000 - 1000)
    expect(before - cutoff).toBeLessThanOrEqual(10 * 60_000 + 1000)
    expect(
      mock
        .callsFor("seo_audits")
        .flat()
        .some((c) => c.method === "insert"),
    ).toBe(true)
  })
})
