import { describe, expect, it } from "vitest"
import { hasNewNumbers } from "@/server/ai/assistant/tenant/numbers"

describe("guarda de números do briefing", () => {
  it("aceita número que existe nos fatos", () => {
    expect(
      hasNewNumbers("A fatura de R$ 4.200,00 vence hoje", [
        "Total: R$ 4.200,00",
      ]),
    ).toBe(false)
    expect(hasNewNumbers("Prazo em 2 dias", ["Vence em 2 dias"])).toBe(false)
    expect(
      hasNewNumbers("Atrasada em 2026-12-01", ["Vence em 2026-12-01"]),
    ).toBe(false)
  })

  it("rejeita número novo", () => {
    expect(
      hasNewNumbers("A fatura de R$ 5.000,00 vence hoje", [
        "Total: R$ 4.200,00",
      ]),
    ).toBe(true)
    expect(hasNewNumbers("Prazo em 3 dias", ["Vence em 2 dias"])).toBe(true)
    expect(
      hasNewNumbers("Atrasada em 2027-12-01", ["Vence em 2026-12-01"]),
    ).toBe(true)
  })

  it("texto sem números passa", () => {
    expect(
      hasNewNumbers("Vence hoje e pede atenção", ["Vence em 2 dias"]),
    ).toBe(false)
  })

  it("aceita porcentagem presente nos fatos e ignora pontuação final", () => {
    expect(hasNewNumbers("Progresso de 40%.", ["Progresso: 40%"])).toBe(false)
    expect(hasNewNumbers("Total de R$ 4.200,00.", ["Total: R$ 4.200,00"])).toBe(
      false,
    )
  })

  it("rejeita número quando não há fatos", () => {
    expect(hasNewNumbers("Atrasada em 9 dias", [])).toBe(true)
  })
})
