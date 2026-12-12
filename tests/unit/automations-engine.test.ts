import { describe, expect, it } from "vitest"
import type { AutomationDefinition } from "@/lib/ai/automations"
import {
  compare,
  matchDefinition,
  planActions,
  type AutomationRecord,
} from "@/server/automations/engine"

const invoice: AutomationRecord = {
  entityType: "invoice",
  entityId: "11111111-1111-1111-1111-111111111111",
  values: { status: 1, total: 4200, days_overdue: 3 },
  facts: ["Fatura INV-104, R$ 4.200,00, vencida há 3 dias"],
  url: "/app/faturas/11111111-1111-1111-1111-111111111111",
}

const rule: AutomationDefinition = {
  version: 1,
  trigger: "invoice.overdue",
  conditions: [
    { field: "status", op: "eq", value: 1 },
    { field: "days_overdue", op: "gte", value: 1 },
  ],
  actions: [{ action: "notify_user", params: { to: "owner" } }],
}

describe("engine", () => {
  it("compara números, texto, nulo e lista", () => {
    expect(compare("gt", 5000, 4200)).toBe(true)
    expect(compare("in", 4, [1, 2, 3])).toBe(false)
    expect(compare("is_null", null, undefined)).toBe(true)
    expect(compare("contains", "Padaria Central", "central")).toBe(true)
    expect(compare("gte", "abc", 1)).toBe(false)
  })

  it("casa quando todas as condições passam", () => {
    expect(matchDefinition(rule, invoice).matched).toBe(true)
  })

  it("não casa e informa o campo que falhou", () => {
    const strict = {
      ...rule,
      conditions: [{ field: "total", op: "gt" as const, value: 10000 }],
    }
    expect(matchDefinition(strict, invoice)).toEqual({
      matched: false,
      failedField: "total",
    })
  })

  it("lista vazia de condições casa com tudo", () => {
    expect(matchDefinition({ ...rule, conditions: [] }, invoice).matched).toBe(
      true,
    )
  })

  it("campo ausente não casa", () => {
    const missing = {
      ...rule,
      conditions: [{ field: "assignee_id", op: "is_null" as const }],
    }
    expect(matchDefinition(missing, invoice).matched).toBe(false)
  })

  it("planeja as ações na ordem da regra", () => {
    const planned = planActions(
      {
        ...rule,
        actions: [
          {
            action: "create_task",
            params: { title: "Cobrar", due_in_days: 2 },
          },
          { action: "notify_user", params: { to: "owner" } },
        ],
      },
      invoice,
    )
    expect(planned.map((a) => a.action)).toEqual(["create_task", "notify_user"])
  })
})
