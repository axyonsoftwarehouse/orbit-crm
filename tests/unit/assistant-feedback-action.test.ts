import { beforeEach, describe, expect, it, vi } from "vitest"

const client = { tag: "ssr" }

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  membership: { tenantId: "t1", role: "member" } as {
    tenantId: string
    role: "member" | "admin" | "owner"
  } | null,
}))

const { recordMock, loggerWarn } = vi.hoisted(() => ({
  recordMock: vi.fn(),
  loggerWarn: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({
  getUser: async () => state.user,
}))
vi.mock("@/lib/tenant", () => ({
  getActiveMembership: async () => state.membership,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => client,
}))
vi.mock("@/server/queries/assistant-briefings", () => ({
  recordBriefingFeedback: recordMock,
}))
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: loggerWarn, error: vi.fn() },
}))

import { recordBriefingFeedbackAction } from "@/server/actions/assistant-feedback"

describe("recordBriefingFeedbackAction", () => {
  beforeEach(() => {
    state.user = { id: "u1" }
    state.membership = { tenantId: "t1", role: "member" }
    recordMock.mockReset()
    recordMock.mockResolvedValue(undefined)
    loggerWarn.mockReset()
  })

  it("sem usuário não grava", async () => {
    state.user = null

    await recordBriefingFeedbackAction({ briefingId: "b1", action: "viewed" })

    expect(recordMock).not.toHaveBeenCalled()
  })

  it("sem membership não grava", async () => {
    state.membership = null

    await recordBriefingFeedbackAction({ briefingId: "b1", action: "viewed" })

    expect(recordMock).not.toHaveBeenCalled()
  })

  it("member grava viewed com o tenant e o usuário da sessão", async () => {
    await recordBriefingFeedbackAction({ briefingId: "b1", action: "viewed" })

    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "t1",
        userId: "u1",
        briefingId: "b1",
        itemKey: null,
        action: "viewed",
      }),
    )
    expect(recordMock.mock.calls[0]?.[0]).toMatchObject({ client })
  })

  it("clicked com itemKey grava a ação", async () => {
    await recordBriefingFeedbackAction({
      briefingId: "b1",
      itemKey: "signal-1",
      action: "clicked",
    })

    expect(recordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        briefingId: "b1",
        itemKey: "signal-1",
        action: "clicked",
      }),
    )
  })

  it("clicked sem itemKey não grava", async () => {
    await recordBriefingFeedbackAction({ briefingId: "b1", action: "clicked" })

    expect(recordMock).not.toHaveBeenCalled()
  })

  it("dismissed sem itemKey não grava", async () => {
    await recordBriefingFeedbackAction({
      briefingId: "b1",
      itemKey: "   ",
      action: "dismissed",
    })

    expect(recordMock).not.toHaveBeenCalled()
  })

  it("ação inválida não grava", async () => {
    await recordBriefingFeedbackAction({
      briefingId: "b1",
      action: "deleted",
    } as never)

    expect(recordMock).not.toHaveBeenCalled()
  })

  it("falha ao gravar nunca lança para o cliente", async () => {
    recordMock.mockRejectedValue(new Error("boom"))

    await expect(
      recordBriefingFeedbackAction({ briefingId: "b1", action: "viewed" }),
    ).resolves.toBeUndefined()
    expect(loggerWarn).toHaveBeenCalledWith(
      "assistant.feedback_action_failed",
      expect.objectContaining({ error: "boom" }),
    )
  })
})
