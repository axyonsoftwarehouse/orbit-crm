import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabaseMock, hasCall } from "./supabase-mock"

const TENANT = "11111111-1111-4111-8111-111111111111"
const CAMPAIGN = "33333333-3333-4333-8333-333333333333"
const LEAD = "44444444-4444-4444-8444-444444444444"

type Row = Record<string, unknown>

const state = vi.hoisted(() => ({
  supabase: null as unknown,
  admin: null as unknown,
  resendKey: "re_teste" as string | undefined,
}))

vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => ({ tenantId: TENANT, role: "owner" }),
}))
vi.mock("@/lib/auth", () => ({ getUser: async () => ({ id: "u1" }) }))
vi.mock("@/lib/env", () => ({
  env: () => ({
    RESEND_API_KEY: state.resendKey,
    NEXT_PUBLIC_SITE_URL: "https://orbit.test",
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => state.supabase,
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => state.admin,
}))
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }))
vi.mock("@/server/leads/insert-activity", () => ({
  insertLeadActivity: vi.fn(),
}))
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl")
  const messages = (await import("@/messages/pt-BR.json")).default
  return {
    getLocale: async () => "pt-BR",
    getTranslations: async (namespace: string) =>
      createTranslator({
        locale: "pt-BR",
        messages,
        namespace: namespace as never,
      }),
  }
})
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { GET } from "@/app/api/campaigns/unsubscribe/route"
import { signUnsubscribeToken } from "@/lib/campaigns"
import { sendEmail } from "@/lib/email"
import {
  createCampaignAction,
  sendCampaignAction,
} from "@/server/actions/campaigns"

function recipient(status: string, error: string | null = null): Row {
  return {
    id: "r1",
    lead_id: LEAD,
    email: "lead@orbit.test",
    name: "Lead",
    company: null,
    status,
    error,
  }
}

function setup(options: {
  status?: string
  updatedAt?: string
  recipients?: Row[]
  unsubs?: { data: unknown; error: unknown }
}) {
  const mock = createSupabaseMock({
    email_campaigns: (calls) =>
      calls.some((c) => c.method === "update")
        ? { data: [{ id: CAMPAIGN }], error: null }
        : {
            data: {
              id: CAMPAIGN,
              name: "Camp",
              subject: "Oi",
              body: "Mensagem",
              status: options.status ?? "draft",
              updated_at: options.updatedAt ?? new Date().toISOString(),
            },
            error: null,
          },
    email_campaign_recipients: {
      data: options.recipients ?? [recipient("pending")],
      error: null,
    },
    email_unsubscribes: options.unsubs ?? { data: [], error: null },
    leads: {
      data: [
        { id: LEAD, name: "Lead", company: null, email: "lead@orbit.test" },
      ],
      error: null,
    },
  })
  state.supabase = mock.client
  const campaignStatuses = () =>
    mock
      .callsFor("email_campaigns")
      .flat()
      .filter((c) => c.method === "update")
      .map((c) => (c.args[0] as { status: string }).status)
  return { ...mock, campaignStatuses }
}

beforeEach(() => {
  state.resendKey = "re_teste"
  vi.mocked(sendEmail).mockReset().mockResolvedValue({ sent: true })
})

describe("sendCampaignAction", () => {
  it("sem e-mail configurado, avisa e mantém o rascunho", async () => {
    state.resendKey = undefined
    const { campaignStatuses } = setup({})
    const result = await sendCampaignAction(CAMPAIGN)
    expect(result.error).toMatch(/não está configurado/)
    expect(campaignStatuses()).toEqual([])
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("não envia e devolve ao rascunho se a lista de descadastro falhar", async () => {
    const { campaignStatuses } = setup({
      unsubs: { data: null, error: { message: "falhou" } },
    })
    const result = await sendCampaignAction(CAMPAIGN)
    expect(result.error).toBeTruthy()
    expect(sendEmail).not.toHaveBeenCalled()
    expect(campaignStatuses()).toEqual(["sending", "draft"])
  })

  it("consulta o descadastro só dos destinatários (sem teto de linhas)", async () => {
    const { callsFor } = setup({
      unsubs: { data: [{ email: "lead@orbit.test" }], error: null },
    })
    const result = await sendCampaignAction(CAMPAIGN)
    expect(result).toEqual({ sent: 0, failed: 0, skipped: 1 })
    expect(sendEmail).not.toHaveBeenCalled()
    expect(
      hasCall(callsFor("email_unsubscribes")[0], "in", "email", [
        "lead@orbit.test",
      ]),
    ).toBe(true)
  })

  it("se todos falharem, volta a rascunho", async () => {
    vi.mocked(sendEmail).mockResolvedValue({ sent: false, error: "429" })
    const { campaignStatuses } = setup({})
    expect(await sendCampaignAction(CAMPAIGN)).toMatchObject({ failed: 1 })
    expect(campaignStatuses()).toEqual(["sending", "draft"])
  })

  it.each([
    ["falha", recipient("failed", "429")],
    ["e-mail não configurado", recipient("skipped", "email_not_configured")],
  ])("reenvia destinatário com %s", async (_label, row) => {
    const { campaignStatuses } = setup({ status: "sent", recipients: [row] })
    expect(await sendCampaignAction(CAMPAIGN)).toMatchObject({ sent: 1 })
    expect(campaignStatuses()).toEqual(["sending", "sent"])
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "campaign-r1" }),
    )
  })

  it("não reenvia para quem já recebeu ou se descadastrou", async () => {
    const { campaignStatuses } = setup({
      status: "sent",
      recipients: [recipient("sent"), recipient("skipped", "unsubscribed")],
    })
    expect((await sendCampaignAction(CAMPAIGN)).error).toMatch(/já foi enviada/)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(campaignStatuses()).toEqual([])
  })

  it("envio em andamento não é retomado; interrompido é", async () => {
    setup({ status: "sending" })
    expect((await sendCampaignAction(CAMPAIGN)).error).toBeTruthy()
    expect(sendEmail).not.toHaveBeenCalled()

    setup({
      status: "sending",
      updatedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
    })
    expect(await sendCampaignAction(CAMPAIGN)).toMatchObject({ sent: 1 })
  })
})

describe("createCampaignAction", () => {
  it("não cria a campanha se a lista de descadastro falhar", async () => {
    const { callsFor } = setup({
      unsubs: { data: null, error: { message: "falhou" } },
    })
    const form = new FormData()
    form.set("name", "Camp")
    form.set("subject", "Assunto")
    form.set("body", "Mensagem")
    form.append("lead_ids", LEAD)
    expect((await createCampaignAction(undefined, form)).error).toBeTruthy()
    expect(callsFor("email_campaigns")).toEqual([])
  })
})

describe("GET /api/campaigns/unsubscribe", () => {
  const request = () =>
    new Request(
      `https://orbit.test/api/campaigns/unsubscribe?t=${signUnsubscribeToken(TENANT, "lead@orbit.test")}`,
    )

  it("confirma quando grava", async () => {
    state.admin = createSupabaseMock().client
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("Descadastro confirmado")
  })

  it("não confirma quando o banco recusa", async () => {
    state.admin = createSupabaseMock({
      email_unsubscribes: { data: null, error: { message: "falhou" } },
    }).client
    const response = await GET(request())
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("confirmado")
  })
})
