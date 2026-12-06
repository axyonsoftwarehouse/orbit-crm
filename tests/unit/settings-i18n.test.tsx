import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { CompanySettingsForm } from "@/app/app/configuracoes/company-settings-form"
import { MemberRowActions } from "@/app/app/configuracoes/member-row-actions"
import { RevokeInvitationButton } from "@/app/app/configuracoes/revoke-invitation-button"
import { ResetEmailTemplateButton } from "@/app/app/configuracoes/reset-email-template-button"
import { WebToLeadForm } from "@/app/app/configuracoes/web-to-lead-form"

vi.mock("@/server/actions/tenant", () => ({
  updateTenantSettingsAction: vi.fn(),
  updateWebToLeadAction: vi.fn(),
}))

vi.mock("@/server/actions/team", () => ({
  removeMemberAction: vi.fn(),
  updateMemberRoleAction: vi.fn(),
  revokeInvitationAction: vi.fn(),
}))

vi.mock("@/server/actions/email", () => ({
  resetEmailTemplateAction: vi.fn(),
}))

describe("configurações restantes i18n (de-DE e en)", () => {
  it("CompanySettingsForm, MemberRowActions e RevokeInvitationButton traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <CompanySettingsForm
          name="Acme"
          primaryColor="#0062FF"
          logoUrl={null}
          canEdit={true}
        />
        <MemberRowActions userId="u1" role="admin" canManage={true} />
        <RevokeInvitationButton id="inv1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByLabelText("Unternehmensname *")).toBeInTheDocument()
    expect(screen.getByText("Eigentümer")).toBeInTheDocument()
    expect(screen.getByText("Widerrufen")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CompanySettingsForm
          name="Acme"
          primaryColor="#0062FF"
          logoUrl={null}
          canEdit={true}
        />
        <MemberRowActions userId="u1" role="admin" canManage={true} />
        <RevokeInvitationButton id="inv1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByLabelText("Company name *")).toBeInTheDocument()
    expect(screen.getByText("Owner")).toBeInTheDocument()
    expect(screen.getByText("Revoke")).toBeInTheDocument()
  })

  it("ResetEmailTemplateButton e WebToLeadForm traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <ResetEmailTemplateButton templateKey="welcome" />
        <WebToLeadForm
          enabled={true}
          sourceId={null}
          slug="acme"
          sources={[]}
          canManage={true}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Zurücksetzen")).toBeInTheDocument()
    expect(
      screen.getByText("Öffentliches Formular (Web-to-Lead)"),
    ).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ResetEmailTemplateButton templateKey="welcome" />
        <WebToLeadForm
          enabled={true}
          sourceId={null}
          slug="acme"
          sources={[]}
          canManage={true}
        />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Restore")).toBeInTheDocument()
    expect(screen.getByText("Public form (web-to-lead)")).toBeInTheDocument()
  })
})
