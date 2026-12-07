import { z } from "zod"

const optionalHex = z
  .preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida")
      .optional(),
  )
  .transform((v) => v ?? null)

const optionalText = (max: number) =>
  z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().max(max).optional(),
    )
    .transform((v) => v ?? null)

export const brandKitSchema = z.object({
  company_id: z.string().uuid(),
  enforce_brand: z.boolean().default(true),
  primary_color: optionalHex,
  secondary_color: optionalHex,
  accent_color: optionalHex,
  tone_of_voice: optionalText(300),
  visual_style: optionalText(400),
  audience: optionalText(300),
  guidelines: optionalText(2000),
})

export type BrandKitInput = z.infer<typeof brandKitSchema>

export type BrandKitSummary = {
  enforce_brand: boolean
  primary_color: string | null
  secondary_color: string | null
  accent_color: string | null
  tone_of_voice: string | null
  visual_style: string | null
  audience: string | null
  guidelines: string | null
}

export type BrandAssetRef = {
  kind: "image" | "video"
  title: string
  note: string | null
  is_reference: boolean
}

/**
 * Monta um bloco de contexto conciso do Kit de Marca + referências visuais
 * para injetar em prompts do Copiloto / geração de posts e imagens.
 * Retorna `null` se `enforce_brand` estiver desligado ou se não houver dados.
 */
export function formatBrandKitForPrompt(
  kit: BrandKitSummary | null,
  assets: BrandAssetRef[] = [],
  overrideEnforce?: boolean,
): string | null {
  const enforce = overrideEnforce ?? kit?.enforce_brand ?? false
  if (!enforce || !kit) return null

  const lines: string[] = []
  const colors = [kit.primary_color, kit.secondary_color, kit.accent_color]
    .filter(Boolean)
    .join(", ")
  if (colors) lines.push(`Paleta de cores: ${colors}`)
  if (kit.tone_of_voice) lines.push(`Tom de voz: ${kit.tone_of_voice}`)
  if (kit.visual_style) lines.push(`Estilo visual: ${kit.visual_style}`)
  if (kit.audience) lines.push(`Público-alvo: ${kit.audience}`)
  if (kit.guidelines) lines.push(`Diretrizes: ${kit.guidelines}`)

  const refs = assets.filter((a) => a.is_reference).slice(0, 6)
  if (refs.length > 0) {
    lines.push(
      `Referências aprovadas: ${refs
        .map((r) => `${r.title}${r.note ? ` (${r.note})` : ""}`)
        .join("; ")}`,
    )
  }

  return lines.length > 0 ? lines.join("\n") : null
}
