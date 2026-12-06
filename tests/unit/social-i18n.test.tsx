import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { SocialPreview } from "@/components/app/social-preview"
import { SocialPostFormDialog } from "@/app/app/social/social-post-form-dialog"
import { SocialSettingsForm } from "@/app/app/social/configuracoes/social-settings-form"
import { SocialPostActions } from "@/app/app/social/[id]/social-post-actions"
import { ManualPublishPanel } from "@/app/app/social/[id]/manual-publish-panel"

vi.mock("@/server/actions/social", () => ({
  createSocialPostAction: vi.fn(),
  updateSocialPostAction: vi.fn(),
  updateSocialSettingsAction: vi.fn(),
  approveSocialPostAction: vi.fn(),
  cancelSocialPostAction: vi.fn(),
  deleteSocialPostAction: vi.fn(),
  rejectSocialPostAction: vi.fn(),
  retrySocialPostAction: vi.fn(),
  scheduleSocialPostAction: vi.fn(),
  submitSocialPostAction: vi.fn(),
  markSocialPostPublishedAction: vi.fn(),
}))

describe("módulo Social i18n (de-DE e en)", () => {
  it("SocialPreview, SocialPostFormDialog e SocialSettingsForm traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SocialPreview provider="x" content="" />
        <SocialPostFormDialog companies={[]} accounts={[]} />
        <SocialSettingsForm approvalRequired={false} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText("Der Beitragsinhalt erscheint hier."),
    ).toBeInTheDocument()
    expect(screen.getByText("Neuer Beitrag")).toBeInTheDocument()
    expect(
      screen.getByText("Kundenfreigabe für alle Beiträge verlangen"),
    ).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SocialPreview provider="x" content="" />
        <SocialPostFormDialog companies={[]} accounts={[]} />
        <SocialSettingsForm approvalRequired={false} />
      </NextIntlClientProvider>,
    )
    expect(
      screen.getByText("The post content will appear here."),
    ).toBeInTheDocument()
    expect(screen.getByText("New post")).toBeInTheDocument()
    expect(
      screen.getByText("Require client approval on all posts"),
    ).toBeInTheDocument()
  })

  it("SocialPostActions e ManualPublishPanel traduzem em de-DE e en", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <SocialPostActions id="p1" status="draft" canManage={true} />
        <ManualPublishPanel postId="p1" content="Hallo Welt" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Zur Freigabe einreichen")).toBeInTheDocument()
    expect(screen.getByText("Manuelle Veröffentlichung")).toBeInTheDocument()
    expect(screen.getByText("Als veröffentlicht markieren")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SocialPostActions id="p1" status="draft" canManage={true} />
        <ManualPublishPanel postId="p1" content="Hello world" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Submit for approval")).toBeInTheDocument()
    expect(screen.getByText("Manual publishing")).toBeInTheDocument()
    expect(screen.getByText("Mark as published")).toBeInTheDocument()
  })
})
