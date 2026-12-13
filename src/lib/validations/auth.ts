import { z } from "zod"

export const signInSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(6, "A senha deve ter ao menos 6 caracteres"),
})

export type SignInInput = z.infer<typeof signInSchema>

export const emailSchema = z.string().trim().toLowerCase().email()

/** Nova senha com confirmação (convite do portal e redefinição). */
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "A senha deve ter ao menos 8 caracteres")
      .max(72, "A senha deve ter no máximo 72 caracteres"),
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, {
    message: "As senhas não conferem.",
    path: ["confirm"],
  })

/** Área de onde veio o pedido: decide o link e para onde voltar. */
export type AuthArea = "app" | "portal"

export function parseArea(value: unknown): AuthArea {
  return value === "portal" ? "portal" : "app"
}

export const createTenantSchema = z.object({
  name: z.string().min(2, "Informe o nome da empresa"),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífen")
    .optional(),
})

export type CreateTenantInput = z.infer<typeof createTenantSchema>

/** Campo vazio do formulário vira `null` (volta ao remetente da plataforma). */
const vazioParaNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value

/**
 * Remetente dos e-mails do tenant. Mesmas regras das checagens do banco
 * (0084_tenant_email_sender.sql), para o erro aparecer no formulário.
 */
export const tenantSenderSchema = z
  .object({
    emailFromName: z.preprocess(
      vazioParaNull,
      z
        .string()
        .trim()
        .max(80, "Nome do remetente: até 80 caracteres")
        .regex(
          /^[^<>"\r\n]+$/,
          'Nome do remetente sem < > " ou quebra de linha',
        )
        .nullable(),
    ),
    emailFromAddress: z.preprocess(
      vazioParaNull,
      z
        .string()
        .trim()
        .regex(
          /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i,
          "E-mail do remetente inválido",
        )
        .nullable(),
    ),
  })
  .refine((v) => !v.emailFromName || v.emailFromAddress, {
    message: "Informe o e-mail do remetente junto com o nome",
    path: ["emailFromAddress"],
  })
