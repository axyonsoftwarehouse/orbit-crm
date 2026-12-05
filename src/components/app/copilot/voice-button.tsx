"use client"

import { useEffect, useRef } from "react"
import { useTranslations } from "next-intl"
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
  const t = useTranslations("copilot.voice")
  const { supported, listening, start, stop, transcript, error } =
    useSpeechRecognition(locale)
  const latest = useRef(value)
  // O trecho que o ditado escreveu por último e quanto da transcrição já foi
  // "fixado" (quando a pessoa edita o texto, o que veio antes vira dela).
  const written = useRef("")
  const consumed = useRef(0)
  const seen = useRef(0)

  useEffect(() => {
    latest.current = value
  })

  useEffect(() => {
    if (!listening || !transcript || disabled) return
    const current = latest.current
    let base: string
    if (written.current && current.endsWith(written.current)) {
      base = current.slice(0, current.length - written.current.length)
    } else {
      // A pessoa mexeu no texto durante o ditado: mantém tudo e continua dali.
      base = current
      if (written.current) consumed.current = seen.current
    }
    const fresh =
      transcript.length >= consumed.current
        ? transcript.slice(consumed.current)
        : transcript
    const joiner = base && !/\s$/.test(base) ? " " : ""
    written.current = joiner + fresh.trimStart()
    seen.current = transcript.length
    onChange(base + written.current)
    // Só reage ao ditado; `onChange` e `disabled` não devem reiniciá-lo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcript])

  useEffect(() => {
    if (disabled && listening) stop()
  }, [disabled, listening, stop])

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
          aria-label={listening ? t("stop") : t("speak")}
          title={t("help")}
          onClick={() => {
            if (listening) {
              stop()
            } else {
              written.current = ""
              consumed.current = 0
              seen.current = 0
              start()
            }
          }}
        >
          {listening ? <Square /> : <Mic />}
        </Button>
        {listening && (
          <span role="status" className="text-xs font-medium">
            {t("listening")}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive order-last basis-full">
          {t("micError")}
        </p>
      )}
      <p className="text-muted-foreground order-last basis-full text-xs">
        {t("help")}
      </p>
    </>
  )
}
