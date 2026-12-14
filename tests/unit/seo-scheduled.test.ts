import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({ admin: null as unknown }))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => state.admin,
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock("@/server/seo/audit", () => ({
  runSeoAudit: vi.fn(async () => ({
    version: 2,
    checks: [],
    summary: {
      score: 50,
      checksTotal: 1,
      passed: 0,
      warnings: 0,
      failed: 1,
      majorIssues: 1,
      moderateIssues: 0,
      minorIssues: 0,
      issuesTotal: 1,
    },
    site: null,
    pageSpeed: [],
  })),
}))

import { runScheduledSeoAudits } from "@/server/seo/scheduled"
import { logger } from "@/lib/logger"

type Call = { method: string; args: unknown[] }

describe("runScheduledSeoAudits", () => {
  beforeEach(() => vi.clearAllMocks())

  it("erro ao gravar o resultado marca a auditoria como falha", async () => {
    const mock = createSupabaseMock({
      seo_sites: {
        data: [
          {
            id: "s1",
            tenant_id: "t1",
            url: "https://example.com",
            check_interval_days: 7,
          },
        ],
        error: null,
      },
      seo_audits: (calls: Call[]) => {
        if (calls.some((c) => c.method === "insert")) {
          return { data: { id: "a1" }, error: null }
        }
        const update = calls.find((c) => c.method === "update")
        if ((update?.args[0] as { status?: number })?.status === 2) {
          return { data: null, error: { message: "invalid jsonb" } }
        }
        return { data: null, error: null }
      },
    })
    state.admin = mock.client

    const result = await runScheduledSeoAudits()

    expect(result).toEqual({ processed: 1, ok: 0, failed: 1 })
    const updates = mock
      .callsFor("seo_audits")
      .flat()
      .filter((c) => c.method === "update")
      .map((c) => c.args[0] as Record<string, unknown>)
    expect(updates.some((u) => u.status === 3)).toBe(true)
    expect(logger.error).toHaveBeenCalledWith("db.seo_audits.result", {
      error: "invalid jsonb",
    })
  })
})
