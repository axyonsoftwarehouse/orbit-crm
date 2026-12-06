import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { PortalNav } from "@/app/portal/(portal)/portal-nav"
import { PortalLoginForm } from "@/app/portal/login/login-form"
import { PortalLanguageSwitcher } from "@/components/portal/portal-language-switcher"
import { PortalTicketDialog } from "@/app/portal/(portal)/tickets/portal-ticket-dialog"

const refreshMock = vi.fn()
const setUserLocaleMock = vi.fn(async () => {})

vi.mock("next/navigation", () => ({
  usePathname: () => "/portal/projetos",
  useRouter: () => ({ refresh: refreshMock }),
}))

vi.mock("@/server/actions/locale", () => ({
  setUserLocaleAction: (...args: unknown[]) =>
    (setUserLocaleMock as (...a: unknown[]) => Promise<void>)(...args),
}))

describe("portal i18n (de-DE e en)", () => {
  it("PortalNav traduz todos os itens em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PortalNav />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Übersicht")).toBeInTheDocument()
    expect(screen.getByText("Projekte")).toBeInTheDocument()
    expect(screen.getByText("Angebote")).toBeInTheDocument()
    expect(screen.getByText("Rechnungen")).toBeInTheDocument()
    expect(screen.getByText("Verträge")).toBeInTheDocument()
    expect(screen.getByText("Hilfe")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PortalNav />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Overview")).toBeInTheDocument()
    expect(screen.getByText("Projects")).toBeInTheDocument()
    expect(screen.getByText("Estimates")).toBeInTheDocument()
    expect(screen.getByText("Invoices")).toBeInTheDocument()
    expect(screen.getByText("Contracts")).toBeInTheDocument()
    expect(screen.getByText("Help")).toBeInTheDocument()
  })

  it("PortalLoginForm traduz rótulos e links em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PortalLoginForm />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Im Portal anmelden")).toBeInTheDocument()
    expect(screen.getByText("Passwort vergessen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PortalLoginForm />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Sign in to portal")).toBeInTheDocument()
    expect(screen.getByText("Forgot password")).toBeInTheDocument()
  })

  it("PortalLanguageSwitcher grava o novo idioma e recarrega", async () => {
    render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PortalLanguageSwitcher />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("DE")).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(screen.getByText("EN"))
    await waitFor(() => {
      expect(setUserLocaleMock).toHaveBeenCalledWith("en")
      expect(refreshMock).toHaveBeenCalled()
    })
  })

  it("PortalTicketDialog traduz botão em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <PortalTicketDialog />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Neues Ticket")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PortalTicketDialog />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("New ticket")).toBeInTheDocument()
  })
})
