import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"
import {
  buildCampaignEmailHtml,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from "@/lib/campaigns"
import { renderCampaignText } from "@/lib/campaign-text"
import { resolveTourId } from "@/lib/tours/definitions"

vi.mock("@/server/actions/campaigns", () => ({
  createCampaignAction: vi.fn(async () => ({})),
}))

import { CampaignComposer } from "@/app/app/campanhas/nova/campaign-composer"

describe("campanhas de cold mail", () => {
  it("renderCampaignText substitui {{nome}} e {{empresa}}", () => {
    const out = renderCampaignText("Olá {{nome}} da {{EMPRESA}}!", {
      nome: "Carlos",
      empresa: "Clínica Vida",
    })
    expect(out).toBe("Olá Carlos da Clínica Vida!")
  })

  it("buildCampaignEmailHtml escapa HTML e inclui link de descadastro", () => {
    const html = buildCampaignEmailHtml(
      "Olá {{nome}}!\n\nTemos <script>alert(1)</script> novidade.",
      { nome: "Ana" },
      "https://orbit.test/api/campaigns/unsubscribe?t=abc",
      "Descadastrar",
    )
    expect(html).toContain("Olá Ana!")
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
    expect(html).toContain("https://orbit.test/api/campaigns/unsubscribe?t=abc")
    expect(html).toContain("Descadastrar")
  })

  it("token de descadastro assina, valida e rejeita adulteração", () => {
    const token = signUnsubscribeToken("tenant-1", "Lead@Example.com")
    expect(verifyUnsubscribeToken(token)).toEqual({
      tenantId: "tenant-1",
      email: "lead@example.com",
    })
    expect(verifyUnsubscribeToken(`${token}x`)).toBeNull()
    expect(verifyUnsubscribeToken("invalido")).toBeNull()
  })

  it("resolveTourId mapeia /app/campanhas para campaigns", () => {
    expect(resolveTourId("/app/campanhas")).toBe("campaigns")
    expect(resolveTourId("/app/campanhas/nova")).toBe("campaigns")
  })

  it("CampaignComposer renderiza em de-DE e atualiza prévia ao vivo", async () => {
    render(
      <NextIntlClientProvider locale="de-DE" messages={deDE}>
        <CampaignComposer
          statuses={[{ id: "st-1", name: "Neu" }]}
          leads={[
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "Herr Weber",
              company: "Weber GmbH",
              email: "weber@example.de",
              status_id: "st-1",
              status_name: "Neu",
              unsubscribed: false,
            },
          ]}
        />
      </NextIntlClientProvider>,
    )

    expect(screen.getByText("Neue E-Mail-Kampagne")).toBeInTheDocument()
    const bodyInput = screen.getByLabelText("Nachricht")
    await userEvent.type(bodyInput, "Hallo ")
    await userEvent.click(screen.getByRole("button", { name: "{{nome}}" }))
    expect(screen.getByText(/Hallo\s+Herr Weber/)).toBeInTheDocument()
  })

  it("CampaignComposer renderiza em en e marca leads descadastrados", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CampaignComposer
          statuses={[]}
          leads={[
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "Jane Doe",
              company: "Acme",
              email: "jane@acme.com",
              status_id: null,
              status_name: null,
              unsubscribed: true,
            },
          ]}
        />
      </NextIntlClientProvider>,
    )

    expect(screen.getByText("New email campaign")).toBeInTheDocument()
    expect(screen.getByText("Unsubscribed")).toBeInTheDocument()
  })
})
