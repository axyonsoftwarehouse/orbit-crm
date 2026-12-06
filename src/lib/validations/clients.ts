import { z } from "zod"
import { LOCALES } from "@/i18n/config"
import { DEFAULT_CLIENT_LOCALE } from "@/lib/i18n/client-locale"

const optionalText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((value) => (value ? value : undefined))

export const companySchema = z.object({
  name: z.string().trim().min(1).max(200),
  vat: optionalText,
  phone: optionalText,
  website: optionalText,
  address: optionalText,
  city: optionalText,
  state: optionalText,
  zip: optionalText,
  country: optionalText,
  locale: z.enum(LOCALES).default(DEFAULT_CLIENT_LOCALE),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((value) => (value ? value : undefined)),
})

export type CompanyInput = z.infer<typeof companySchema>

export const contactSchema = z.object({
  first_name: z.string().trim().min(1).max(120),
  last_name: optionalText,
  email: z
    .union([z.string().trim().email(), z.literal("")])
    .optional()
    .transform((value) => (value ? value : undefined)),
  phone: optionalText,
  title: optionalText,
  locale: z
    .union([z.enum(LOCALES), z.literal("")])
    .optional()
    .transform((value) => (value ? value : null)),
  is_primary: z.boolean().default(false),
})

export type ContactInput = z.infer<typeof contactSchema>
