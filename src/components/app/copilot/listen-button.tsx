"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Square, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/lib/user-prefs"
import { useBrowserSupport } from "./use-speech"

/** Tira marcações de markdown que o leitor falaria em voz alta. */
function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .trim()
}

// Só uma mensagem fala por vez: quem estiver falando é parado ao iniciar outra.
let stopCurrent: (() => void) | null = null

export function ListenButton({
  text,
  locale,
}: {
  text: string
  locale: Locale
}) {
  const t = useTranslations("copilot")
  const supported = useBrowserSupport(
    () => typeof window !== "undefined" && "speechSynthesis" in window,
  )
  const [speaking, setSpeaking] = useState(false)
  const active = useRef(false)

  useEffect(
    () => () => {
      if (active.current) window.speechSynthesis?.cancel()
    },
    [],
  )

  if (!supported) return null

  function toggle() {
    const synth = window.speechSynthesis
    if (speaking) {
      active.current = false
      stopCurrent = null
      synth.cancel()
      setSpeaking(false)
      return
    }
    stopCurrent?.()
    const utterance = new SpeechSynthesisUtterance(plain(text))
    utterance.lang = locale
    const language = locale.split("-")[0].toLowerCase()
    const voice = synth
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith(language))
    if (voice) utterance.voice = voice
    const stopMine = () => {
      if (!active.current) return
      active.current = false
      if (stopCurrent === stopMine) stopCurrent = null
      setSpeaking(false)
    }
    const done = stopMine
    utterance.onend = done
    utterance.onerror = done
    active.current = true
    stopCurrent = stopMine
    setSpeaking(true)
    synth.cancel()
    synth.speak(utterance)
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={toggle}
      aria-label={speaking ? t("stop") : t("listen")}
      className="h-auto min-h-8 text-[0.9em]"
    >
      {speaking ? <Square /> : <Volume2 />}
      {speaking ? t("stop") : t("listen")}
    </Button>
  )
}
