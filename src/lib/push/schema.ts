import { z } from "zod"

/** Chave de inscrição push (base64url, com ou sem padding), até 200 caracteres. */
export const base64urlKey = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+={0,2}$/)

/** Endpoint do serviço de push: URL `https:` com até 1000 caracteres. */
export const httpsEndpoint = z
  .string()
  .max(1000)
  .refine((value) => {
    try {
      return new URL(value).protocol === "https:"
    } catch {
      return false
    }
  })

export const pushKeys = z.object({ p256dh: base64urlKey, auth: base64urlKey })
