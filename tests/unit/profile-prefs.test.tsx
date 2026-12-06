import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateUserPrefsAction: vi.fn(async (...args: unknown[]) => ({
    args,
    ok: true as const,
  })),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: vi.fn() }),
}))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/profile", () => ({
  updateUserPrefsAction: mocks.updateUserPrefsAction,
  updateNotificationPrefsAction: vi.fn(async () => undefined),
}))
vi.mock("@/server/actions/push", () => ({
  subscribePushAction: vi.fn(),
  unsubscribePushAction: vi.fn(),
  removeDeviceAction: vi.fn(),
  sendTestPushAction: vi.fn(),
}))

import { ProfilePrefsForm } from "@/app/app/configuracoes/profile-prefs-form"
import { PushSection } from "@/app/app/configuracoes/push-section"
import { NotificationPrefsForm } from "@/app/app/configuracoes/notification-prefs-form"
import deDE from "@/messages/de-DE.json"

function withDe(children: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="de-DE" messages={deDE}>
      {children}
    </NextIntlClientProvider>
  )
}

beforeEach(() => {
  mocks.refresh.mockClear()
  mocks.updateUserPrefsAction.mockClear()
})

describe("ProfilePrefsForm", () => {
  const prefs = {
    locale: "de-DE" as const,
    timeZone: "Europe/Berlin",
    textScale: 100 as const,
  }

  it("mostra os três idiomas com nome nativo", () => {
    render(
      withDe(
        <ProfilePrefsForm
          prefs={prefs}
          timeZones={["Europe/Berlin", "America/Sao_Paulo"]}
        />,
      ),
    )
    expect(screen.getByLabelText("Sprache")).toBeInTheDocument()
    expect(
      screen.getByRole("option", { name: "Português (Brasil)" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "Deutsch" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "English" })).toBeInTheDocument()
  })

  it("salvar idioma chama a action com { locale: 'en' } e depois router.refresh", async () => {
    render(
      withDe(<ProfilePrefsForm prefs={prefs} timeZones={["Europe/Berlin"]} />),
    )
    await userEvent.selectOptions(screen.getByLabelText("Sprache"), "en")
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    expect(mocks.updateUserPrefsAction).toHaveBeenCalledWith({ locale: "en" })
  })
})

describe("ProfilePrefsForm falha", () => {
  it("se a action falhar, não chama router.refresh", async () => {
    mocks.updateUserPrefsAction.mockResolvedValueOnce({
      ok: false,
      error: "x",
    } as never)
    render(
      withDe(
        <ProfilePrefsForm
          prefs={{ locale: "de-DE", timeZone: "Europe/Berlin", textScale: 100 }}
          timeZones={["Europe/Berlin"]}
        />,
      ),
    )
    await userEvent.selectOptions(screen.getByLabelText("Textgröße"), "125")
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }))
    await waitFor(() =>
      expect(mocks.updateUserPrefsAction).toHaveBeenCalledWith({
        textScale: 125,
      }),
    )
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})

describe("aba Notificações em de-DE", () => {
  it("não contém texto em português", async () => {
    const { container } = render(
      withDe(
        <>
          <PushSection
            vapidPublicKey="k"
            devices={[
              {
                id: "d1",
                endpoint: "https://push.example/abc",
                label: "Chrome · Windows",
                createdAt: "2026-03-05T12:00:00Z",
              },
            ]}
            timeZone="Europe/Berlin"
          />
          <NotificationPrefsForm notifyEmail />
        </>,
      ),
    )
    expect(
      await screen.findByText(
        "Dieser Browser kann keine Benachrichtigungen empfangen.",
      ),
    ).toBeInTheDocument()
    const text = container.textContent ?? ""
    for (const word of ["Ativar", "Silêncio", "aparelho"]) {
      expect(text).not.toContain(word)
    }
    expect(text).toContain("Ruhezeit")
    expect(text).toContain("aktiviert am 05.03.2026")
  })
})
