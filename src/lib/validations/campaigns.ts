import { z } from "zod"

export const CAMPAIGN_MAX_RECIPIENTS = 50

export const createCampaignSchema = z.object({
  name: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(5).max(8000),
  lead_ids: z.array(z.string().uuid()).min(1).max(CAMPAIGN_MAX_RECIPIENTS),
})

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>
