import { z } from "zod"

/**
 * Contrato dos eventos que a Easy Prospect (repositório agencycrm) envia para
 * POST /api/integrations/easyprospect. O id do evento é gerado lá, uma vez, e
 * se repete em todo reenvio; é ele que torna o processamento idempotente.
 *
 * Mapeamento decidido: compra vira cliente com fatura, cadastro vira lead,
 * mensagem de contato vira ticket, amostra baixada vira lead, compra não
 * concluída vira lead com a tentativa anotada.
 */

const email = z.string().trim().toLowerCase().email().max(200)
const shortText = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null)
const money = z.number().finite().min(0).max(10_000_000)

/**
 * Como a pessoa chegou ao cadastro: a resposta opcional "como nos conheceu?"
 * e a utm do link que levou direto à página de cadastro. Opcionais: versões
 * antigas da Easy Prospect não mandam, e o cadastro vale do mesmo jeito.
 */
export const SIGNUP_ORIGINS = [
  "linkedin",
  "grupo",
  "google",
  "indicacao",
  "camara",
  "outro",
] as const

const signupData = z.object({
  userId: shortText(100),
  email,
  name: optionalText(200),
  locale: optionalText(10),
  origin: z.enum(SIGNUP_ORIGINS).nullish().catch(null),
  utm: z
    .object({
      source: optionalText(60),
      medium: optionalText(60),
      campaign: optionalText(60),
    })
    .nullish()
    .catch(null),
})

const sampleDownloadData = z.object({
  email,
  locale: optionalText(10),
  via: z.enum(["form", "account"]),
})

const supportMessageData = z.object({
  messageId: shortText(100),
  name: shortText(200),
  email,
  company: optionalText(200),
  subject: shortText(300),
  message: shortText(10_000),
  locale: optionalText(10),
})

const purchaseData = z.object({
  purchaseId: shortText(100),
  email,
  name: optionalText(200),
  taxId: optionalText(60),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  subtotal: money,
  discount: money,
  total: money,
  paidAt: z.iso.datetime({ offset: true }),
  provider: optionalText(30),
  items: z
    .array(
      z.object({
        title: shortText(300),
        price: money,
        leadsCount: z.number().int().min(0).max(10_000_000).nullish(),
      }),
    )
    .min(1)
    .max(100),
})

/**
 * Quem clicou em pagar e não terminou: a compra ficou pendente por mais de
 * meia hora, ou o provedor recusou o pagamento. Vira lead (ou nota no lead
 * que já existe) para a equipe procurar a pessoa no mesmo dia.
 */
const checkoutAbandonedData = z.object({
  purchaseId: shortText(100),
  email,
  name: optionalText(200),
  status: z.enum(["pending", "failed"]),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  total: money,
  provider: optionalText(30),
  startedAt: z.iso.datetime({ offset: true }),
  items: z.array(shortText(300)).min(1).max(100),
})

const base = {
  id: z.string().trim().min(1).max(100),
  occurredAt: z.iso.datetime({ offset: true }),
}

export const easyProspectEventSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("signup"), data: signupData }),
  z.object({
    ...base,
    type: z.literal("sample_download"),
    data: sampleDownloadData,
  }),
  z.object({
    ...base,
    type: z.literal("support_message"),
    data: supportMessageData,
  }),
  z.object({ ...base, type: z.literal("purchase"), data: purchaseData }),
  z.object({
    ...base,
    type: z.literal("checkout_abandoned"),
    data: checkoutAbandonedData,
  }),
])

export type EasyProspectEvent = z.infer<typeof easyProspectEventSchema>
export type EasyProspectEventType = EasyProspectEvent["type"]
