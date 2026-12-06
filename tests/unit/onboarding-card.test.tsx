import { fireEvent, render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { beforeEach, describe, expect, it } from "vitest"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import {
  OnboardingCard,
  type OnboardingStep,
} from "@/components/app/onboarding-card"

const STEPS: OnboardingStep[] = [
  { key: "brand", done: true, href: "/app/configuracoes" },
  { key: "client", done: false, href: "/app/clientes" },
  { key: "project", done: false, href: "/app/projetos" },
  { key: "invoice", done: false, href: "/app/faturas" },
]

describe("OnboardingCard", () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it("exibe progresso e passos em de-DE e permite dispensar salvando no localStorage", () => {
    render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <OnboardingCard tenantId="t-1" steps={STEPS} />
      </NextIntlClientProvider>,
    )

    expect(screen.getByText("Erste Schritte")).toBeInTheDocument()
    expect(screen.getByText(/1 von 4 erledigt/)).toBeInTheDocument()
    expect(screen.getByText("Ersten Kunden anlegen")).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText("Erste Schritte ausblenden"))
    expect(screen.queryByText("Erste Schritte")).not.toBeInTheDocument()
    expect(window.localStorage.getItem("orbit_onboarding_dismissed_t-1")).toBe(
      "1",
    )
  })

  it("não renderiza quando todos os passos estão concluídos (en)", () => {
    const allDone = STEPS.map((s) => ({ ...s, done: true }))
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <OnboardingCard tenantId="t-2" steps={allDone} />
      </NextIntlClientProvider>,
    )
    expect(container.firstChild).toBeNull()
  })
})
