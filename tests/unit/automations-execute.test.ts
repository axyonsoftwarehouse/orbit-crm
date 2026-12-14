import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"
import type { AutomationRecord } from "@/server/automations/engine"
import type { AutomationContext } from "@/server/automations/sources"
import type { AutomationRuleRow } from "@/server/queries/automations"

const {
  claimMock,
  countMock,
  tenantCountMock,
  finishMock,
  suggestMock,
  execMock,
} = vi.hoisted(() => ({
  claimMock: vi.fn(),
  countMock: vi.fn(),
  tenantCountMock: vi.fn(),
  finishMock: vi.fn(),
  suggestMock: vi.fn(),
  execMock: vi.fn(),
}))

vi.mock("@/server/queries/automations", () => ({
  claimRun: claimMock,
  countRunsToday: countMock,
  countTenantRunsToday: tenantCountMock,
  finishRun: finishMock,
  insertSuggestion: suggestMock,
}))

vi.mock("@/server/automations/executors", () => ({
  EXECUTORS: {
    notify_user: execMock,
    draft_email: execMock,
  },
}))

import { executeRule } from "@/server/automations/execute"

const invoice: AutomationRecord = {
  entityType: "invoice",
  entityId: "11111111-1111-4111-8111-111111111111",
  values: { status: 1 },
  facts: ["Fatura vencida"],
  url: "/app/faturas/1",
}

const other: AutomationRecord = {
  ...invoice,
  values: { status: 2 },
}

const rule: AutomationRuleRow = {
  id: "rule-1",
  tenantId: "t1",
  createdBy: "u1",
  scope: "tenant",
  userId: null,
  name: "Fatura vencida",
  description: "Avisa quando a fatura vence",
  definition: {
    version: 1,
    trigger: "invoice.overdue",
    conditions: [{ field: "status", op: "eq", value: 1 }],
    actions: [{ action: "notify_user", params: {} }],
  },
  mode: "suggest",
  status: "active",
  dailyLimit: 20,
  lastRunAt: null,
}

const ctx = {
  tenantId: "t1",
  userId: "u1",
  role: "owner",
  client: {} as SupabaseClient<Database>,
  now: new Date("2026-12-11T12:00:00.000Z"),
  timeZone: "America/Sao_Paulo",
} as AutomationContext

describe("executeRule", () => {
  beforeEach(() => {
    claimMock.mockReset()
    countMock.mockReset()
    tenantCountMock.mockReset()
    tenantCountMock.mockResolvedValue(1)
    finishMock.mockReset()
    suggestMock.mockReset()
    execMock.mockReset()
    claimMock.mockResolvedValue({ claimed: true, runId: "run-1" })
    countMock.mockResolvedValue(1)
    finishMock.mockResolvedValue(undefined)
    suggestMock.mockResolvedValue(undefined)
    execMock.mockResolvedValue({ url: "/x" })
  })

  it("não casa: não reserva e não cria run", async () => {
    const out = await executeRule({
      rule,
      record: other,
      eventId: "e1",
      ctx,
    })
    expect(out).toEqual({ kind: "skipped", runId: null, reason: "no_match" })
    expect(claimMock).not.toHaveBeenCalled()
  })

  it("regra pausada nem tenta", async () => {
    const out = await executeRule({
      rule: { ...rule, status: "paused" },
      record: invoice,
      eventId: "e1",
      ctx,
    })
    expect(out.reason).toBe("inactive")
    expect(claimMock).not.toHaveBeenCalled()
  })

  it("modo suggest cria sugestão e fecha o run", async () => {
    const out = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
    expect(out).toEqual({ kind: "suggested", runId: "run-1" })
    expect(suggestMock).toHaveBeenCalledTimes(1)
    expect(finishMock).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run-1", error: null }),
    )
  })

  it("evento repetido sai como duplicate", async () => {
    claimMock.mockResolvedValue({ claimed: false, runId: null })
    const out = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
    expect(out).toEqual({ kind: "skipped", runId: null, reason: "duplicate" })
    expect(suggestMock).not.toHaveBeenCalled()
  })

  it("teto do tenant bloqueia e registra o motivo", async () => {
    tenantCountMock.mockResolvedValue(201)
    const out = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
    expect(out.reason).toBe("limit")
    expect(finishMock).toHaveBeenCalledWith(
      expect.objectContaining({ error: "limite_do_tenant" }),
    )
  })

  it("teto diário bloqueia e registra o motivo", async () => {
    countMock.mockResolvedValue(21)
    const out = await executeRule({ rule, record: invoice, eventId: "e1", ctx })
    expect(out.reason).toBe("limit")
    expect(finishMock).toHaveBeenCalledWith(
      expect.objectContaining({ error: "limite_diario" }),
    )
  })

  it("modo act recusa ação sensível", async () => {
    const act: AutomationRuleRow = {
      ...rule,
      mode: "act",
      definition: {
        ...rule.definition,
        actions: [{ action: "draft_email", params: {} }],
      },
    }
    const out = await executeRule({
      rule: act,
      record: invoice,
      eventId: "e1",
      ctx,
    })
    expect(out.reason).toBe("act_not_allowed")
    expect(execMock).not.toHaveBeenCalled()
  })

  it("modo act executa ação reversível", async () => {
    const act: AutomationRuleRow = { ...rule, mode: "act" }
    const out = await executeRule({
      rule: act,
      record: invoice,
      eventId: "e1",
      ctx,
    })
    expect(out.kind).toBe("executed")
    expect(execMock).toHaveBeenCalledTimes(1)
  })

  it("erro do executor vira failed com o motivo no run", async () => {
    execMock.mockRejectedValue(new Error("notificacao_falhou"))
    const act: AutomationRuleRow = { ...rule, mode: "act" }
    const out = await executeRule({
      rule: act,
      record: invoice,
      eventId: "e1",
      ctx,
    })
    expect(out.kind).toBe("failed")
    expect(finishMock).toHaveBeenCalledWith(
      expect.objectContaining({ error: "notificacao_falhou" }),
    )
  })
})
