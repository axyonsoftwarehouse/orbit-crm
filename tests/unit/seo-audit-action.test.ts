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

describe("runSeoAuditAction", () => {
  beforeEach(() => vi.clearAllMocks())

  it("as colunas de seo_audits vêm do summary da página inicial", async () => {
    const mock = createSupabaseMock({
      seo_sites: {
        data: { id: "s1", url: "https://example.com", check_interval_days: 0 },
        error: null,
      },
      seo_audits: { data: { id: "a1" }, error: null },
    })
    state.supabase = mock.client

    const data = new FormData()
    data.set("site_id", "s1")
    await expect(runSeoAuditAction(data)).rejects.toThrow(
      "REDIRECT:/app/seo/s1",
    )

    const update = mock
      .callsFor("seo_audits")
      .flat()
      .find(
        (c) =>
          c.method === "update" &&
          (c.args[0] as { status: number }).status === 2,
      )?.args[0] as Record<string, unknown>
    expect(update).toMatchObject({
      status: 2,
      score: 77,
      checks_total: 5,
      issues_total: 3,
      major_issues: 1,
      moderate_issues: 1,
      minor_issues: 1,
    })
  })
})
