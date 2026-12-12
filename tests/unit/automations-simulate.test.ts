import { beforeEach, describe, expect, it, vi } from "vitest"
import type { AutomationDefinition } from "@/lib/ai/automations"
import type { AutomationRecord } from "@/server/automations/engine"
import type { AutomationContext } from "@/server/automations/sources"

const { collectMock } = vi.hoisted(() => ({ collectMock: vi.fn() }))

vi.mock("@/server/automations/sources", () => ({
  collectCandidates: collectMock,
}))

import { simulateRule } from "@/server/automations/simulate"

function record(id: string, daysOverdue: number): AutomationRecord {
  return {
    entityType: "invoice",
    entityId: id,
    values: { status: 1, days_overdue: daysOverdue },
    facts: [`Fatura ${id}`],
    url: `/app/faturas/${id}`,
  }
}

const definition: AutomationDefinition = {
  version: 1,
  trigger: "invoice.overdue",
  conditions: [{ field: "days_overdue", op: "gte", value: 2 }],
  actions: [{ action: "notify_user", params: { to: "owner" } }],
}

const ctx = { tenantId: "t1" } as AutomationContext

describe("simulateRule", () => {
  beforeEach(() => collectMock.mockReset())

  it("conta só os registros que casam", async () => {
    collectMock.mockResolvedValue([
      record("a", 1),
      record("b", 3),
      record("c", 5),
      record("d", 0),
    ])
    const result = await simulateRule({ definition, ctx, days: 30 })
    expect(result.scanned).toBe(4)
    expect(result.matched).toBe(2)
    expect(result.items.map((i) => i.entityId)).toEqual(["b", "c"])
  })

  it("limita a janela a 30 dias sem trocar o limiar do gatilho", async () => {
    collectMock.mockResolvedValue([])
    const result = await simulateRule({ definition, ctx, days: 90 })
    expect(result.days).toBe(30)
    // O limiar da regra (definition.days) não é sobrescrito pela janela.
    const call = collectMock.mock.calls[0][0] as {
      definition: { days?: number }
    }
    expect(call.definition.days).toBeUndefined()
  })

  it("marca truncated acima de 5000 e mostra no máximo 5 exemplos", async () => {
    collectMock.mockResolvedValue(
      Array.from({ length: 5001 }, (_, i) => record(`r${i}`, 3)),
    )
    const result = await simulateRule({ definition, ctx, days: 30 })
    expect(result.truncated).toBe(true)
    expect(result.items).toHaveLength(5)
    expect(result.matched).toBe(5000)
  })

  it("não escreve nada no banco", async () => {
    const client = {
      from: vi.fn(),
    }
    collectMock.mockResolvedValue([])
    await simulateRule({
      definition,
      ctx: { ...ctx, client } as unknown as AutomationContext,
      days: 30,
    })
    expect(client.from).not.toHaveBeenCalled()
  })
})
