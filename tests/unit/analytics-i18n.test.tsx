import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"
import deMessages from "@/messages/de-DE.json"
import enMessages from "@/messages/en.json"
import { GoalFormDialog } from "@/app/app/metas/goal-form-dialog"
import { DeleteGoalButton } from "@/app/app/metas/delete-goal-button"

vi.mock("@/server/actions/goals", () => ({
  createGoalAction: vi.fn(),
  updateGoalAction: vi.fn(),
  deleteGoalAction: vi.fn(),
}))

describe("metas, relatórios e atividades i18n (de-DE e en)", () => {
  it("GoalFormDialog e DeleteGoalButton traduzem em de-DE e en", async () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="de-DE" messages={deMessages}>
        <GoalFormDialog label="Neues Ziel" currency="EUR" />
        <DeleteGoalButton id="g1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Löschen")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Neues Ziel" }))
    expect(screen.getByLabelText("Kennzahl")).toBeInTheDocument()
    expect(screen.getByText("Umsatz (EUR)")).toBeInTheDocument()
    expect(screen.getByText("Abrechenbare Stunden")).toBeInTheDocument()

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <GoalFormDialog label="New goal" currency="USD" />
        <DeleteGoalButton id="g1" />
      </NextIntlClientProvider>,
    )
    expect(screen.getByText("Delete")).toBeInTheDocument()
    expect(screen.getByLabelText("Metric")).toBeInTheDocument()
    expect(screen.getByText("Billable hours")).toBeInTheDocument()
  })
})
