import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import deDE from "@/messages/de-DE.json"

vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: [],
    status: "ready",
    error: undefined,
    sendMessage: vi.fn(),
    addToolOutput: vi.fn(),
    regenerate: vi.fn(),
  }),
}))
vi.mock("@/server/actions/assistant", () => ({
  createAssistantTaskAction: vi.fn(),
}))
vi.mock("@/server/actions/assistant-settings", () => ({
  updateAssistantEnabledAction: vi.fn(),
}))
vi.mock("@/server/actions/gantt", () => ({
  updateTaskScheduleAction: vi.fn(),
  addTaskDependencyAction: vi.fn(),
  removeTaskDependencyAction: vi.fn(),
}))

import { AssistantSettingsForm } from "@/app/app/configuracoes/assistant-settings-form"
import AppError from "@/app/error"
import { ClientAssistant } from "@/components/app/assistant/client-assistant"
import { EmailDraftCard } from "@/components/app/assistant/email-draft-card"
import { TaskProposalCard } from "@/components/app/assistant/task-proposal-card"
import { ProjectGantt } from "@/components/app/project-gantt"
import {
  withLanguage,
  buildLeadSystemPrompt,
} from "@/server/ai/assistant/prompt"

function renderDe(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider
      locale="de-DE"
      messages={deDE}
      timeZone="Europe/Berlin"
    >
      {node}
    </NextIntlClientProvider>,
  )
}

describe("assistente e cronograma em alemão", () => {
  it("assistente do cliente", () => {
    renderDe(
      <ClientAssistant
        companyId="c"
        enabled
        projects={[]}
        members={[]}
        currentUserId="u"
        defaultModel="anthropic/claude-opus-5.5"
      />,
    )
    expect(screen.getByText("Assistent")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Senden" })).toBeInTheDocument()
    expect(screen.getByText(/Fragen Sie etwas zu diesem Kunden/)).toBeVisible()
  })

  it("cartões de tarefa e e-mail", () => {
    renderDe(
      <>
        <TaskProposalCard
          companyId="c"
          input={{}}
          projects={[]}
          members={[]}
          currentUserId="u"
          onResolved={vi.fn()}
        />
        <EmailDraftCard input={{ subject: "S", body: "B", to_name: "Ana" }} />
      </>,
    )
    expect(screen.getByLabelText("Zuständig")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Aufgabe erstellen" }),
    ).toBeInTheDocument()
    expect(screen.getByText("E-Mail-Entwurf")).toBeInTheDocument()
  })

  it("configurações, cronograma vazio e página de erro", () => {
    renderDe(
      <>
        <AssistantSettingsForm
          enabled
          chatEnabled
          monthlyBudgetUsd={30}
          spentUsd={1.5}
          canManage
          globalEnabled
        />
        <ProjectGantt
          projectId="p"
          tasks={[]}
          milestones={[]}
          dependencies={[]}
          projectStart={null}
          projectDeadline={null}
        />
        <AppError error={new Error("x")} reset={vi.fn()} />
      </>,
    )
    expect(screen.getByRole("button", { name: "Speichern" })).toBeVisible()
    expect(screen.getByText(/1,50.*30,00/)).toBeVisible()
    expect(screen.getByText(/Zeitplan/)).toBeVisible()
    expect(screen.getByText("Etwas ist schiefgelaufen")).toBeVisible()
  })

  it("o assistente responde no idioma da pessoa", () => {
    const prompt = buildLeadSystemPrompt({
      leadName: "Sol",
      userName: null,
      today: "2026-12-01",
    })
    expect(withLanguage(prompt, "pt-BR")).toBe(prompt)
    expect(withLanguage(prompt, "de-DE")).toContain("Antworte auf Deutsch")
    expect(withLanguage(prompt, "de-DE")).not.toContain("português do Brasil")
    expect(withLanguage(prompt, "en")).toContain("Always reply in English")
  })
})
