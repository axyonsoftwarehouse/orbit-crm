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

  it("trata datas como unidades, não como componentes numéricos", () => {
    expect(hasNewNumbers("Atrasada há 12 dias", ["Vence em 01/12/2026"])).toBe(
      true,
    )
    expect(hasNewNumbers("Vence em 12/01/2026", ["Vence em 01/12/2026"])).toBe(
      true,
    )
    expect(
      hasNewNumbers("12 itens pedem atenção hoje.", ["Vence em 01/12/2026"]),
    ).toBe(true)
  })

  it("aceita a mesma data em formato equivalente", () => {
    expect(hasNewNumbers("Vence em 01/12/2026", ["Vence em 2026-12-01"])).toBe(
      false,
    )
    expect(hasNewNumbers("Vence em 2026-12-01", ["Vence em 01/12/2026"])).toBe(
      false,
    )
  })

  it("compara data e hora do próximo passo", () => {
    expect(
      hasNewNumbers("Para 05/12/2026 às 10:00", ["Para 05/12/2026 às 10:00"]),
    ).toBe(false)
    expect(
      hasNewNumbers("Para 05/12/2026 às 11:00", ["Para 05/12/2026 às 10:00"]),
    ).toBe(true)
  })

  it("compara também os horários relativos do próximo passo", () => {
    expect(hasNewNumbers("Hoje às 14:30", ["Para Hoje às 14:30"])).toBe(false)
    expect(hasNewNumbers("Amanhã às 09:00", ["Para Hoje às 09:00"])).toBe(true)
    expect(hasNewNumbers("Atrasada há 30 dias", ["Para Hoje às 14:30"])).toBe(
      true,
    )
  })

  it("falha fechado com token numérico inválido", () => {
    expect(hasNewNumbers("Total R$ 4.200,00,00", ["Total R$ 4.200,00"])).toBe(
      true,
    )
  })
})
