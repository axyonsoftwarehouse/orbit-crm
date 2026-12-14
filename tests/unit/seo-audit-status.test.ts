import { describe, expect, it, vi } from "vitest"
import { createSupabaseMock } from "./supabase-mock"

const state = vi.hoisted(() => ({ supabase: null as unknown }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))

import {
  STALE_RUNNING_MS,
  isStaleRunning,
  withEffectiveStatus,
} from "@/server/seo/audit-status"
import {
  getLatestSeoAudit,
  listSeoAuditHistory,
  listSeoSitesPage,
} from "@/server/queries/seo"

const now = Date.parse("2026-12-14T12:00:00Z")
const ago = (ms: number) => new Date(now - ms).toISOString()

describe("auditoria em andamento antiga vira falha na leitura", () => {
  it("status 1 com mais de 10 min é considerado parado", () => {
    expect(STALE_RUNNING_MS).toBe(10 * 60_000)
    expect(
      isStaleRunning({ status: 1, created_at: ago(11 * 60_000) }, now),
    ).toBe(true)
    expect(isStaleRunning({ status: 1, created_at: ago(60_000) }, now)).toBe(
      false,
    )
    expect(
      isStaleRunning({ status: 2, created_at: ago(60 * 60_000) }, now),
    ).toBe(false)
  })

  it("withEffectiveStatus troca só o status de quem parou", () => {
    const stale = { id: "a", status: 1, created_at: ago(20 * 60_000) }
    const fresh = { id: "b", status: 1, created_at: ago(60_000) }
    expect(withEffectiveStatus(stale, now)).toEqual({ ...stale, status: 3 })
    expect(withEffectiveStatus(fresh, now)).toBe(fresh)
  })

  it("consultas devolvem status 3 para status 1 antigo", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    try {
      const staleRow = {
        id: "a1",
        site_id: "s1",
        status: 1,
        created_at: ago(30 * 60_000),
      }
      const freshRow = { ...staleRow, id: "a2", created_at: ago(60_000) }
      state.supabase = createSupabaseMock({
        seo_audits: (calls) =>
          calls.some((c) => c.method === "maybeSingle" || c.method === "limit")
            ? calls.some((c) => c.method === "limit" && c.args[0] === 1)
              ? { data: staleRow, error: null }
              : { data: [staleRow, freshRow], error: null }
            : { data: [staleRow], error: null },
        seo_sites: {
          data: [{ id: "s1", company_id: null }],
          error: null,
          count: 1,
        },
      }).client

      expect((await getLatestSeoAudit("t1", "s1"))?.status).toBe(3)
      const history = await listSeoAuditHistory("t1", "s1")
      expect(history.map((h) => h.status)).toEqual([3, 1])
      const { rows } = await listSeoSitesPage("t1", { page: 1, pageSize: 10 })
      expect(rows[0]?.latestAudit?.status).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })
})
