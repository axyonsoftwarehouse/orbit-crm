import { fireEvent, render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import { beforeEach, describe, expect, it, vi } from "vitest"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import { getTourSteps, resolveTourId } from "@/lib/tours/definitions"

const mocks = vi.hoisted(() => ({
  pathname: "/app",
  drive: vi.fn(),
  driver: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
}))

vi.mock("driver.js", () => ({
  driver: (config: unknown) => {
    mocks.driver(config)
    return { drive: mocks.drive }
  },
}))

import { GuidedTourButton } from "@/components/app/guided-tour-button"

describe("tour guiado (driver.js)", () => {
  beforeEach(() => {
    mocks.pathname = "/app"
    mocks.drive.mockClear()
    mocks.driver.mockClear()
  })

  it("resolve o tour certo para cada rota do CRM", () => {
    expect(resolveTourId("/app")).toBe("dashboard")
    expect(resolveTourId("/app/leads")).toBe("leads")
    expect(resolveTourId("/app/clientes/123")).toBe("clients")
    expect(resolveTourId("/app/projetos")).toBe("projects")
    expect(resolveTourId("/app/faturas")).toBe("invoices")
    expect(resolveTourId("/app/social")).toBe("social")
    expect(resolveTourId("/app/assistente/abc")).toBe("assistant")
    expect(resolveTourId("/app/despesas")).toBe("general")
    expect(getTourSteps("/app").length).toBeGreaterThanOrEqual(5)
  })

  it("inicia o tour traduzido em de-DE e en ao clicar no botão Guia", () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <GuidedTourButton />
      </NextIntlClientProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: /Anleitung/ }))
    expect(mocks.drive).toHaveBeenCalledTimes(1)
    const configDe = mocks.driver.mock.calls[0]?.[0] as {
      nextBtnText: string
      doneBtnText: string
      steps: { popover: { title: string } }[]
    }
    expect(configDe.nextBtnText).toBe("Weiter")
    expect(configDe.doneBtnText).toBe("Fertig")
    expect(configDe.steps[0]?.popover.title).toBe("Willkommen bei Orbit CRM")
    unmount()

    mocks.pathname = "/app/leads"
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <GuidedTourButton />
      </NextIntlClientProvider>,
    )
    fireEvent.click(screen.getByRole("button", { name: /guide/i }))
    const configEn = mocks.driver.mock.calls[1]?.[0] as {
      nextBtnText: string
      steps: { popover: { title: string } }[]
    }
    expect(configEn.nextBtnText).toBe("Next")
    expect(configEn.steps[0]?.popover.title).toBe("Leads pipeline")
  })
})
