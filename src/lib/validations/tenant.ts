import { z } from "zod"
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/format"

const prefixSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .regex(/^[A-Za-z0-9_-]+$/, "Use apenas letras, números, hífen ou _")

export const tenantSettingsSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome da empresa").max(120),
  primary_color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida")
    .default("#0062FF"),
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
  invoice_prefix: prefixSchema.default("INV-"),
  estimate_prefix: prefixSchema.default("EST-"),
  ticket_prefix: prefixSchema.default("TCK-"),
})

export type TenantSettingsInput = z.infer<typeof tenantSettingsSchema>
