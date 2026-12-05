import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  setGuestLocaleAction: vi.fn<(locale: string) => Promise<void>>(),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock("@/server/actions/locale", () => ({
  setGuestLocaleAction: mocks.setGuestLocaleAction,
}))
vi.mock("@/server/actions/auth", () => ({ signInAction: vi.fn() }))

import { LanguageSwitcher } from "@/components/auth/language-switcher"
import { LoginForm } from "@/app/(auth)/login/login-form"
import deDE from "@/messages/de-DE.json"
import ptBR from "@/messages/pt-BR.json"

describe("telas de entrada", () => {
  beforeEach(() => {
    mocks.refresh.mockClear()
    mocks.setGuestLocaleAction.mockClear()
  })

  it("login em de-DE mostra os textos alemães do botão e dos campos", () => {
    render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <LoginForm />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeTruthy()
    expect(screen.getByLabelText("E-Mail")).toBeTruthy()
    expect(screen.getByLabelText("Passwort")).toBeTruthy()
    expect(screen.getByText("Passwort vergessen?")).toBeTruthy()
  })

  it("login em pt-BR continua igual", () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LoginForm />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy()
    expect(screen.getByLabelText("Senha")).toBeTruthy()
  })

  it("seletor chama setGuestLocaleAction('en') e recarrega a página", async () => {
    render(
      <NextIntlClientProvider locale="pt-BR" messages={ptBR}>
        <LanguageSwitcher />
      </NextIntlClientProvider>,
    )
    await userEvent.selectOptions(screen.getByLabelText("Idioma"), "en")
    expect(mocks.setGuestLocaleAction).toHaveBeenCalledWith("en")
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })
})
