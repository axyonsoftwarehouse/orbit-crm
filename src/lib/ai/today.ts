import { z } from "zod"
import { LOCALES } from "@/lib/user-prefs"

export const TODAY_SIGNAL_KINDS = [
  "task",
  "project",
  "invoice",
  "contract",
  "lead",
  "ticket",
] as const

export type TodaySignalKind = (typeof TODAY_SIGNAL_KINDS)[number]

export const TODAY_BRIEFING_ITEM_LIMIT = 5

export const todayModelItemSchema = z.object({
  signalId: z.string().min(1),
  why: z.string().trim().min(1).max(300),
  nextStep: z.string().trim().min(1).max(300),
})
export const todayModelSchema = z.object({
  summary: z.string().trim().min(1).max(400),
  items: z.array(todayModelItemSchema).max(TODAY_BRIEFING_ITEM_LIMIT),
})

export const todayBriefingItemSchema = z.object({
  signalId: z.string().min(1),
  kind: z.enum(TODAY_SIGNAL_KINDS),
  title: z.string().min(1),
  facts: z.array(z.string()),
  why: z.string().min(1),
  nextStep: z.string().min(1),
  url: z.string().startsWith("/app/"),
})
export const todayBriefingSchema = z.object({
  summary: z.string(),
  items: z.array(todayBriefingItemSchema),
  /** Idioma em que foi gerado; ausente em registros antigos (português). */
  locale: z.enum(LOCALES).optional(),
})

export const todayRouteBodySchema = z.object({
  regenerate: z.boolean().optional(),
})

export type TodayModel = z.infer<typeof todayModelSchema>
export type TodayBriefingItem = z.infer<typeof todayBriefingItemSchema>
export type TodayBriefing = z.infer<typeof todayBriefingSchema>
export type TodayBriefingSource = "ai" | "fallback"
export type TodayBriefingResponse = {
  briefingId: string | null
  summary: string
  items: TodayBriefingItem[]
  source: TodayBriefingSource
  generatedAt: string
}
