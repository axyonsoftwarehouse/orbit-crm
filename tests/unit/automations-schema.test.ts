import { describe, expect, it } from "vitest"
import {
  AUTOMATION_FIELDS,
  automationDefinitionSchema,
  describeDefinition,
} from "@/lib/ai/automations"

describe("automationDefinitionSchema", () => {
  it("aceita regra de fatura vencida com duas ações", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "invoice.overdue",
      conditions: [{ field: "status", op: "eq", value: 1 }],
      actions: [
        { action: "notify_user", params: { to: "owner" } },
        {
          action: "create_task",
          params: { title: "Cobrar fatura", due_in_days: 2 },
        },
      ],
    })
    expect(parsed.success).toBe(true)
  })

  it("recusa campo que não pertence ao gatilho", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "invoice.overdue",
      conditions: [{ field: "assignee_id", op: "is_null" }],
      actions: [{ action: "notify_user", params: {} }],
    })
    expect(parsed.success).toBe(false)
  })

  it("recusa mais de 3 ações", () => {
    const parsed = automationDefinitionSchema.safeParse({
      version: 1,
      trigger: "task.overdue",
      conditions: [],
      actions: Array.from({ length: 4 }, () => ({
        action: "notify_user",
        params: {},
      })),
    })
    expect(parsed.success).toBe(false)
  })

  it("recusa gatilho desconhecido", () => {
    expect(
      automationDefinitionSchema.safeParse({
        version: 1,
        trigger: "invoice.paid",
        conditions: [],
        actions: [{ action: "notify_user", params: {} }],
      }).success,
    ).toBe(false)
  })

  it("exige lista no operador in", () => {
    expect(
      automationDefinitionSchema.safeParse({
        version: 1,
        trigger: "task.overdue",
        conditions: [{ field: "status", op: "in", value: 1 }],
        actions: [{ action: "notify_user", params: {} }],
      }).success,
    ).toBe(false)
  })

  it("descreve a regra em português", () => {
    const text = describeDefinition({
      version: 1,
      trigger: "lead.stalled",
      days: 7,
      conditions: [],
      actions: [{ action: "propose_follow_up", params: {} }],
    })
    expect(text).toContain("7 dias")
    expect(text).toContain("follow-up")
  })

  it("mostra os parâmetros da ação na frase canônica", () => {
    const text = describeDefinition({
      version: 1,
      trigger: "invoice.overdue",
      conditions: [],
      actions: [
        {
          action: "create_task",
          params: { name: "Cobrar fatura", due_in_days: 2 },
        },
      ],
    })
    expect(text).toContain("name: Cobrar fatura")
    expect(text).toContain("due_in_days: 2")
  })

  it("todo gatilho declara ao menos um campo", () => {
    for (const fields of Object.values(AUTOMATION_FIELDS)) {
      expect(fields.length).toBeGreaterThan(0)
    }
  })
})
