import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import enMessages from "@/messages/en.json"
import { SocialPostFormDialog } from "@/app/app/social/social-post-form-dialog"
import type { SocialAccount } from "@/server/queries/social"

const { createSocialPostAction } = vi.hoisted(() => ({
  createSocialPostAction: vi.fn(async () => ({ success: "Post created." })),
}))

vi.mock("@/server/actions/social", () => ({
  createSocialPostAction,
  updateSocialPostAction: vi.fn(),
}))

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const company = { id: "c1", name: "Easy Prospect" }
const accounts = [
  {
    id: "a1",
    provider: "linkedin",
    display_name: "Conta A",
    company_id: "c1",
  },
  {
    id: "a2",
    provider: "linkedin",
    display_name: "Conta B",
    company_id: "c1",
  },
] as unknown as SocialAccount[]

function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: "New post" }))
}

describe("SocialPostFormDialog (novo post)", () => {
  it("abre em branco depois de criar um post", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SocialPostFormDialog companies={[company]} accounts={accounts} />
      </NextIntlClientProvider>,
    )

    openDialog()
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "c1" },
    })
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Primeiro post" },
    })
    fireEvent.click(screen.getByRole("checkbox", { name: /Conta A/ }))
    expect(screen.getByRole("checkbox", { name: /Conta A/ })).toBeChecked()

    fireEvent.submit(screen.getByRole("textbox").closest("form")!)
    await waitFor(() => expect(createSocialPostAction).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument(),
    )

    openDialog()
    expect(screen.getByRole("combobox")).toHaveValue("")
    expect(screen.getByRole("textbox")).toHaveValue("")
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box).not.toBeChecked()
    }
  })
})
