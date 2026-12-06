import { z } from "zod"
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/format"

export const tenantSettingsSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome da empresa").max(120),
  primary_color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida")
    .default("#0062FF"),
  currency: z.enum(SUPPORTED_CURRENCIES).default(DEFAULT_CURRENCY),
})

export type TenantSettingsInput = z.infer<typeof tenantSettingsSchema>
