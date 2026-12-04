"use client"

import type { CSSProperties } from "react"
import { Button } from "@/components/ui/button"
import { TEXT_SCALES, type TextScale } from "@/lib/user-prefs"
import { updateUserPrefsAction } from "@/server/actions/profile"

export function nextScale(scale: TextScale): TextScale {
  return TEXT_SCALES[(TEXT_SCALES.indexOf(scale) + 1) % TEXT_SCALES.length]
}

/**
 * Estilo do contêiner do chat. O `fontSize` em % cobre o texto herdado; as
 * variáveis refazem os tamanhos `text-xs/sm/base` do Tailwind (que são em
 * `rem` e ignorariam o contêiner), então campos, cartões e botões crescem
 * junto.
 */
export function scaleStyle(scale: TextScale): CSSProperties {
  const k = scale / 100
  return {
    fontSize: `${scale}%`,
    "--text-xs": `${0.75 * k}rem`,
    "--text-sm": `${0.875 * k}rem`,
    "--text-base": `${k}rem`,
  } as CSSProperties
}

export function TextScaleButton({
  scale,
  onChange,
}: {
  scale: TextScale
  onChange: (scale: TextScale) => void
}) {
  async function cycle() {
    const next = nextScale(scale)
    onChange(next)
    const result = await updateUserPrefsAction({ textScale: next }).catch(
      () => ({ ok: false as const }),
    )
    if (!result.ok) onChange(scale)
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={cycle}
      aria-label={`A+ aumentar o texto (atual: ${scale}%)`}
      title="Aumentar o texto"
      className="h-auto min-h-8 text-[0.9em]"
    >
      A+
    </Button>
  )
}
