"use client"

import { useEffect, useRef } from "react"
import { Mic, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Locale } from "@/lib/user-prefs"
import { useSpeechRecognition } from "./use-speech"

export const VOICE_HELP =
  "No Chrome e no Edge, o navegador envia o áudio ao Google ou à Microsoft para transcrever. O Orbit não grava áudio."

/**
 * Ditado: o texto vai para a caixa e nunca é enviado sozinho. Durante o
 * ditado só o trecho ditado é substituído; o que a pessoa já tinha digitado
 * fica antes dele.
 */
export function VoiceButton({
  locale,
  value,
  onChange,
  disabled,
}: {
  locale: Locale
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const { supported, listening, start, stop, transcript } =
    useSpeechRecognition(locale)
  const base = useRef("")

  useEffect(() => {
    if (!listening || !transcript) return
    const prefix = base.current
    const joiner = prefix && !/\s$/.test(prefix) ? " " : ""
    onChange(prefix + joiner + transcript.trimStart())
    // Só reage ao ditado; `onChange` e `value` mudam a cada tecla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcript])

  if (!supported) return null

  return (
    <>
      <div className="flex flex-col items-start gap-1">
        <Button
          type="button"
          size="icon"
          variant={listening ? "destructive" : "outline"}
          disabled={disabled}
          aria-pressed={listening}
          aria-label={listening ? "Parar de falar" : "Falar"}
          title={VOICE_HELP}
          onClick={() => {
            if (listening) {
              stop()
            } else {
              base.current = value
              start()
            }
          }}
        >
          {listening ? <Square /> : <Mic />}
        </Button>
        {listening && (
          <span role="status" className="text-xs font-medium">
            Ouvindo…
          </span>
        )}
      </div>
      <p className="text-muted-foreground order-last basis-full text-xs">
        {VOICE_HELP}
      </p>
    </>
  )
}
