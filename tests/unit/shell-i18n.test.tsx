import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"

vi.mock("next/navigation", () => ({
  usePathname: () => "/app",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock("@/server/actions/tenant", () => ({ setActiveTenantAction: vi.fn() }))

import { AppSidebar } from "@/components/app/app-sidebar"
import { Pagination } from "@/components/app/pagination"
import { SidebarProvider } from "@/components/ui/sidebar"
import {
  CONTRACT_STATUSES,
  ESTIMATE_STATUSES,
  INVOICE_STATUSES,
  MILESTONE_STATUSES,
  PROJECT_STATUSES,
  SOCIAL_POST_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "@/lib/constants"
import { formatNextStep } from "@/lib/lead-activity"
import { statusLabel } from "@/lib/i18n/status"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

// jsdom não implementa matchMedia (usado pelo hook do menu lateral).
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia

const MESSAGES = { "pt-BR": ptBR, "de-DE": deDE, en } as const

function wrap(locale: keyof typeof MESSAGES, children: ReactNode) {
  return (
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      {children}
    </NextIntlClientProvider>
  )
}

const memberships = [
  {
    role: "owner",
    tenantId: "t1",
    tenant: { id: "t1", name: "Acme" },
  },
] as unknown as Parameters<typeof AppSidebar>[0]["memberships"]

function sidebarLabels(locale: keyof typeof MESSAGES) {
  const { container, unmount } = render(
    wrap(
      locale,
      <SidebarProvider>
        <AppSidebar
          memberships={memberships}
          activeTenantId="t1"
          isSuperAdmin
          copilotEnabled
        />
      </SidebarProvider>,
    ),
  )
  const labels = [
    ...container.querySelectorAll('[data-slot="sidebar-menu-button"] span'),
  ]
    .map((node) => node.textContent ?? "")
    .filter(Boolean)
  unmount()
  return labels
}

// Nomes iguais em pt-BR e de-DE.
const SAME_IN_DE = new Set(["Leads", "SEO", "Social", "Timesheet", "Tickets"])

describe("menu lateral", () => {
  it("de-DE: nenhum item com o texto de pt-BR, exceto nomes iguais", () => {
    const pt = sidebarLabels("pt-BR")
    const de = sidebarLabels("de-DE")
    expect(pt).toContain("Visão geral")
    expect(pt).toContain("Plataforma")
    expect(de).toHaveLength(pt.length)
    pt.forEach((label, index) => {
      if (SAME_IN_DE.has(label)) expect(de[index]).toBe(label)
      else expect(de[index]).not.toBe(label)
    })
    expect(de).toContain("Übersicht")
  })
})

describe("statusLabel", () => {
  it("devolve o rótulo alemão de cada status de tarefa", () => {
    const t = (key: string) =>
      (deDE.status as unknown as Record<string, Record<string, string>>)[
        key.split(".")[0]
      ][key.split(".")[1]]
    expect(
      Object.keys(TASK_STATUSES).map((key) => statusLabel(t, "task", key)),
    ).toEqual([
      "Nicht begonnen",
      "Wartet auf Rückmeldung",
      "Im Test",
      "In Bearbeitung",
      "Erledigt",
    ])
  })

  it("pt-BR de todas as mensagens de status segue os mapas de constants", () => {
    for (const [key, config] of Object.entries(TASK_STATUSES)) {
      expect(ptBR.status.task[key as unknown as "1"]).toBe(config.label)
    }
  })
})

describe("mensagens de status", () => {
  it("pt-BR é idêntico aos rótulos de constants.ts (todos os grupos)", () => {
    const groups = {
      task: TASK_STATUSES,
      project: PROJECT_STATUSES,
      invoice: INVOICE_STATUSES,
      estimate: ESTIMATE_STATUSES,
      contract: CONTRACT_STATUSES,
      ticket: TICKET_STATUSES,
      taskPriority: TASK_PRIORITIES,
      ticketPriority: TICKET_PRIORITIES,
      milestone: MILESTONE_STATUSES,
      socialPost: SOCIAL_POST_STATUSES,
    } as const
    const status = ptBR.status as unknown as Record<
      string,
      Record<string, string>
    >
    for (const [group, map] of Object.entries(groups)) {
      for (const [key, config] of Object.entries(map)) {
        expect(status[group][key], `${group}.${key}`).toBe(config.label)
      }
    }
  })
})

describe("formatNextStep", () => {
  it("em de-DE usa as frases e o formato do idioma", () => {
    const now = new Date("2026-12-05T12:00:00Z")
    const phrases = {
      today: (time: string) => `Heute um ${time}`,
      tomorrow: (time: string) => `Morgen um ${time}`,
      yesterday: (time: string) => `Gestern um ${time}`,
      dateAt: (date: string, time: string) => `${date} um ${time}`,
    }
    expect(
      formatNextStep(
        "2026-12-06T13:30:00Z",
        now,
        "Europe/Berlin",
        "de-DE",
        phrases,
      ),
    ).toBe("Morgen um 14:30")
    expect(formatNextStep("2026-12-06T13:30:00Z", now)).toBe("Amanhã às 10:30")
  })
})

describe("Pagination", () => {
  it("em en mostra Next/Previous", () => {
    render(
      wrap(
        "en",
        <Pagination
          page={2}
          total={120}
          pageSize={20}
          hrefFor={(p) => `?p=${p}`}
        />,
      ),
    )
    expect(screen.getByText("Previous")).toBeInTheDocument()
    expect(screen.getByText("Next")).toBeInTheDocument()
    expect(screen.getByText(/Page 2 of 6/)).toBeInTheDocument()
  })

  it("em pt-BR mantém o texto atual", () => {
    render(
      wrap(
        "pt-BR",
        <Pagination
          page={1}
          total={120}
          pageSize={20}
          hrefFor={(p) => `?p=${p}`}
        />,
      ),
    )
    expect(screen.getByText("Próxima")).toBeInTheDocument()
    expect(
      screen.getByText("Página 1 de 6 · 120 registro(s)"),
    ).toBeInTheDocument()
  })
})

describe("TASK_STATUSES", () => {
  it("em pt-BR continua com os rótulos atuais", () => {
    expect(Object.values(TASK_STATUSES).map((s) => s.label)).toEqual([
      "Não iniciada",
      "Aguardando retorno",
      "Em teste",
      "Em andamento",
      "Concluída",
    ])
  })
})
