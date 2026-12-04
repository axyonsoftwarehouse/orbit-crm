"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { Locale } from "@/lib/user-prefs"

type RecognitionResult = { 0: { transcript: string } }
type RecognitionEvent = { results: ArrayLike<RecognitionResult> }
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onend: (() => void) | null
  onerror: ((event?: { error?: string }) => void) | null
  start(): void
  stop(): void
  abort?(): void
}
type RecognitionCtor = new () => Recognition

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const noopSubscribe = () => () => {}

/** Navegador sem suporte (ou servidor): `false`. Sem divergência de hidratação. */
export function useBrowserSupport(check: () => boolean): boolean {
  return useSyncExternalStore(noopSubscribe, check, () => false)
}

export function useSpeechRecognition(locale: Locale) {
  const supported = useBrowserSupport(() => getCtor() !== null)
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [error, setError] = useState(false)
  const recognition = useRef<Recognition | null>(null)

  // Sem isto o microfone continuaria aberto depois de sair da página.
  useEffect(
    () => () => {
      const rec = recognition.current
      if (!rec) return
      rec.onresult = null
      rec.onend = null
      rec.onerror = null
      recognition.current = null
      if (rec.abort) rec.abort()
      else rec.stop()
    },
    [],
  )

  const start = useCallback(() => {
    const Ctor = getCtor()
    if (!Ctor || recognition.current) return
    const rec = new Ctor()
    rec.lang = locale
    rec.interimResults = true
    rec.continuous = true
    rec.onresult = (event) => {
      let text = ""
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript
      }
      setTranscript(text)
    }
    const finish = () => {
      recognition.current = null
      setListening(false)
    }
    rec.onend = finish
    rec.onerror = (event) => {
      if (event?.error === "not-allowed" || event?.error === "audio-capture") {
        setError(true)
      }
      finish()
    }
    recognition.current = rec
    setTranscript("")
    setError(false)
    setListening(true)
    try {
      rec.start()
    } catch {
      finish()
    }
  }, [locale])

  const stop = useCallback(() => {
    recognition.current?.stop()
  }, [])

  return { supported, listening, start, stop, transcript, error }
}
