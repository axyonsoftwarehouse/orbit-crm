import { describe, expect, it } from "vitest"
import { compactAssistantParts } from "@/server/assistant/compact-parts"

const big = (name: string, id: string, size: number) => ({
  type: `tool-${name}`,
  toolCallId: id,
  state: "output-available",
  input: {},
  output: { rows: "x".repeat(size) },
})

describe("compactAssistantParts", () => {
  it("não mexe em nada que já cabe (só tira reasoning)", () => {
    const parts = [
      { type: "reasoning", text: "pensando", state: "done" },
      { type: "text", text: "oi" },
    ]
    expect(compactAssistantParts(parts, 60_000)).toEqual([
      { type: "text", text: "oi" },
    ])
  })

  it("resume leituras da mais antiga para a mais nova, só até caber", () => {
    const parts = [big("a", "1", 400), big("b", "2", 400), big("c", "3", 400)]
    const out = compactAssistantParts(parts, 900) as Record<string, unknown>[]
    expect(out[0]!.output).toMatchObject({ truncated: true })
    expect(out[1]!.output).toMatchObject({ truncated: true })
    expect(out[2]!.output).toEqual({ rows: "x".repeat(400) })
  })

  it("nunca resume cartões nem rascunho de e-mail", () => {
    const card = big("proposeTask", "c1", 800)
    const draft = big("draftEmail", "d1", 800)
    const out = compactAssistantParts([card, draft], 500)
    expect(out).toEqual([card, draft])
  })
})
