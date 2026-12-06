import { describe, expect, it, vi } from "vitest"
import { createTranslator } from "next-intl"
import ptBR from "@/messages/pt-BR.json"
import deDE from "@/messages/de-DE.json"
import en from "@/messages/en.json"

const state = vi.hoisted(() => ({
  locale: "de-DE" as "pt-BR" | "de-DE" | "en",
  membership: null as { tenantId: string; role: string } | null,
}))

vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTranslations: async (namespace?: string) => {
    const messages =
      state.locale === "de-DE" ? deDE : state.locale === "en" ? en : ptBR
    return createTranslator({
      locale: state.locale,
      messages,
      namespace: namespace as never,
    })
  },
}))

vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/auth", () => ({
  getUser: async () => ({ id: "user-1" }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { createExpenseAction } from "@/server/actions/expenses"
import { createGoalAction } from "@/server/actions/goals"
import { saveEmailTemplateAction } from "@/server/actions/email"
import { updateAssistantEnabledAction } from "@/server/actions/assistant-settings"

describe("server actions i18n (de-DE e en)", () => {
  it("traduz mensagens de empresa inativa, permissão e validação Zod em de-DE e en", async () => {
    state.membership = null

    state.locale = "de-DE"
    expect(await createExpenseAction(undefined, new FormData())).toEqual({
      error: "Kein aktives Unternehmen.",
    })

    state.locale = "en"
    expect(await createGoalAction(undefined, new FormData())).toEqual({
      error: "No active company.",
    })

    state.membership = { tenantId: "t1", role: "member" }
    state.locale = "de-DE"
    expect(await saveEmailTemplateAction(undefined, new FormData())).toEqual({
      error: "Sie haben keine Berechtigung, Vorlagen zu bearbeiten.",
    })

    state.locale = "en"
    expect(
      await updateAssistantEnabledAction(undefined, new FormData()),
    ).toEqual({
      error: "You do not have permission to change the assistant.",
    })
  })
})
