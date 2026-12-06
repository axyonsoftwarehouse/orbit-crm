"use client"

import type { CSSProperties } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { TEXT_SCALES, type TextScale } from "@/lib/user-prefs"
import { updateUserPrefsAction } from "@/server/actions/profile"

export function nextScale(scale: TextScale): TextScale {
  return TEXT_SCALES[(TEXT_SCALES.indexOf(scale) + 1) % TEXT_SCALES.length]
}

/**
 * Atributos do contêiner do chat. O `fontSize` em % cobre o texto sem classe;
 * `data-text-scale` + `--chat-scale` ativam as regras de globals.css que
 * escalam `text-xs/sm/base/lg` (o tema é `@theme inline`, com valores fixos).
 */
export function scaleProps(scale: TextScale) {
  return {
    "data-text-scale": scale,
    style: {
      fontSize: `${scale}%`,
      "--chat-scale": String(scale / 100),
    } as CSSProperties,
  }
}

export function TextScaleButton({
  scale,
  onChange,
}: {
  scale: TextScale
  onChange: (scale: TextScale) => void
}) {
  const t = useTranslations("copilot")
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
      aria-label={t("textScaleLabel", { scale })}
      title={t("textScaleTitle")}
      className="h-auto min-h-8 text-[0.9em]"
    >
      A+
    </Button>
  )
}
