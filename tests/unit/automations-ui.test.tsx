import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import {
  RuleList,
  type RuleListTexts,
} from "@/components/app/automations/rule-list"
import { SimulationPanel } from "@/components/app/automations/simulation-panel"

const ruleTexts: RuleListTexts = {
  empty: "Nenhuma regra ainda.",
  daily: "até {limit} por dia",
  paused: "pausada",
  suggesting: "sugerindo",
  acting: "agindo",
}

const simulationTexts = {
  scanned: "{count} analisados",
  matched: "{count} casaram",
  truncated: "recorte limitado",
  days: "{days} dias",
  empty: "nada casou",
}

describe("tela de automações", () => {
  it("a lista mostra a frase canônica, não o JSON", () => {
    render(
      <RuleList
        texts={ruleTexts}
        rules={[
          {
            id: "r1",
            name: "Fatura vencida",
            canonical: "Fatura vencida → avisar a pessoa.",
            status: "active",
            mode: "suggest",
            dailyLimit: 20,
          },
        ]}
      />,
    )
    expect(
      screen.getByText("Fatura vencida → avisar a pessoa."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/"trigger"/)).not.toBeInTheDocument()
    expect(screen.getByText(/até 20 por dia/)).toBeInTheDocument()
  })

  it("a lista vazia explica que não há regra", () => {
    render(<RuleList rules={[]} texts={ruleTexts} />)
    expect(screen.getByText("Nenhuma regra ainda.")).toBeInTheDocument()
  })

  it("a simulação mostra recorte e aviso de truncado", () => {
    render(
      <SimulationPanel
        texts={simulationTexts}
        result={{
          scanned: 5000,
          matched: 12,
          truncated: true,
          days: 30,
          items: [
            {
              entityType: "invoice",
              entityId: "i1",
              title: "Fatura INV-104",
              url: "/app/faturas/i1",
              actions: [{ action: "notify_user", params: {} }],
            },
          ],
        }}
      />,
    )
    expect(screen.getByText(/5000 analisados/)).toBeInTheDocument()
    expect(screen.getByText("recorte limitado")).toBeInTheDocument()
    expect(screen.getByText("Fatura INV-104")).toBeInTheDocument()
  })
})
