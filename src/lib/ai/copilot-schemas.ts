import { z } from "zod"
import { LEAD_ACTIVITY_TYPES, type LeadActivityType } from "@/lib/lead-activity"
import { proposeTaskInputSchema } from "@/lib/ai/assistant-schemas"

/**
 * Esquemas dos cartões do Copiloto. São a entrada das ferramentas (sem
 * transformações, para virar JSON Schema) e também o que a server action de
 * confirmação valida de novo antes de gravar.
 */

/** Hora local da pessoa, no fuso do perfil: `YYYY-MM-DDTHH:mm`. */
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Data e hora inválidas.")

const text = (max: number) => z.string().max(max).optional()

export const proposeLeadInputSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(191),
  company: text(500),
  title: text(500),
  email: z.string().max(320).optional(),
  phone: text(500),
  website: text(500),
  city: text(500),
  country: text(500),
  status_id: z.string().uuid().optional(),
  source_id: z.string().uuid().optional(),
  value: z.number().min(0).optional(),
  description: text(5000),
})

export type ProposeLeadInput = z.infer<typeof proposeLeadInputSchema>

const activityTypes = Object.keys(LEAD_ACTIVITY_TYPES) as [
  LeadActivityType,
  ...LeadActivityType[],
]

export const proposeLeadActivityInputSchema = z.object({
  lead_id: z.string().uuid(),
  type: z.enum(activityTypes),
  description: z.string().trim().min(1, "Escreva algo").max(2000),
  next_step_at: localDateTime.optional(),
  next_step_note: text(500),
})

export type ProposeLeadActivityInput = z.infer<
  typeof proposeLeadActivityInputSchema
>

export const proposeLeadStatusChangeInputSchema = z.object({
  lead_id: z.string().uuid(),
  status_id: z.string().uuid(),
})

export type ProposeLeadStatusChangeInput = z.infer<
  typeof proposeLeadStatusChangeInputSchema
>

/** Tarefa do Copiloto: projeto obrigatório, sem cliente (difere da ficha). */
export const copilotTaskInputSchema = proposeTaskInputSchema.extend({
  assignee_id: z.string().uuid().optional(),
})

export type CopilotTaskInput = z.infer<typeof copilotTaskInputSchema>

export const proposeCalendarEventInputSchema = z.object({
  title: z.string().trim().min(1, "Informe o título").max(200),
  start_at: localDateTime,
  end_at: localDateTime.optional(),
  description: text(5000),
  company_id: z.string().uuid().optional(),
  project_id: z.string().uuid().optional(),
})

export type ProposeCalendarEventInput = z.infer<
  typeof proposeCalendarEventInputSchema
>

export const proposeSocialPostInputSchema = z.object({
  company_id: z.string().uuid(),
  content: z.string().trim().min(1, "Escreva o texto do post").max(3000),
  target_ids: z
    .array(z.string().uuid())
    .min(1, "Escolha ao menos uma conta social")
    .max(10),
  requires_approval: z.boolean().optional(),
  brand_asset_id: z.string().uuid().optional(),
  follow_brand_kit: z.boolean().optional(),
})

export type ProposeSocialPostInput = z.infer<
  typeof proposeSocialPostInputSchema
>

/** Resultado de um cartão, gravado pela server action (nunca pelo modelo). */
export const cardOutputSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done"), id: z.string(), url: z.string() }),
  z.object({ status: z.literal("discarded") }),
  z.object({ status: z.literal("error"), message: z.string() }),
])

export type CardOutput = z.infer<typeof cardOutputSchema>

export const CARD_TOOL_NAMES = [
  "proposeLead",
  "proposeLeadActivity",
  "proposeLeadStatusChange",
  "proposeTask",
  "proposeCalendarEvent",
  "proposeSocialPost",
] as const

export type CardToolName = (typeof CARD_TOOL_NAMES)[number]

export function isCardToolName(value: unknown): value is CardToolName {
  return (
    typeof value === "string" &&
    (CARD_TOOL_NAMES as readonly string[]).includes(value)
  )
}
