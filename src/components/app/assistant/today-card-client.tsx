"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ExternalLink, RefreshCw, Sparkles, X } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { TodayBriefingItem, TodayBriefingResponse } from "@/lib/ai/today"
import { cn } from "@/lib/utils"
import { recordBriefingFeedbackAction } from "@/server/actions/assistant-feedback"

const FALLBACK_NOTE =
  "Resumo automático indisponível; mostrando os itens prioritários."
const LOAD_ERROR = "Não foi possível carregar o Hoje agora."

function isBriefingItem(value: unknown): value is TodayBriefingItem {
  if (!value || typeof value !== "object") return false
  const item = value as Record<string, unknown>
  return (
    typeof item.signalId === "string" &&
    typeof item.kind === "string" &&
    typeof item.title === "string" &&
    Array.isArray(item.facts) &&
    item.facts.every((fact) => typeof fact === "string") &&
    typeof item.why === "string" &&
    typeof item.nextStep === "string" &&
    typeof item.url === "string" &&
    item.url.startsWith("/app/")
  )
}

/** A rota é nossa, mas uma resposta inesperada não pode derrubar o cartão. */
function parseBriefingResponse(value: unknown): TodayBriefingResponse | null {
  if (!value || typeof value !== "object") return null
  const data = value as Record<string, unknown>
  if (data.briefingId !== null && typeof data.briefingId !== "string") {
    return null
  }
  if (typeof data.summary !== "string") return null
  if (!Array.isArray(data.items) || !data.items.every(isBriefingItem)) {
    return null
  }
  if (data.source !== "ai" && data.source !== "fallback") return null
  if (typeof data.generatedAt !== "string") return null

  return {
    briefingId: data.briefingId,
    summary: data.summary,
    items: data.items,
    source: data.source,
    generatedAt: data.generatedAt,
  }
}

export function TodayCardClient({
  initial,
}: {
  initial: TodayBriefingResponse | null
}) {
  const [briefing, setBriefing] = useState<TodayBriefingResponse | null>(
    initial,
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const autoLoaded = useRef(false)
  const viewedBriefingId = useRef<string | null>(null)
  const dismissedKeys = useRef(new Set<string>())
  const pendingDismissals = useRef(new Set<string>())

  const load = useCallback(async (regenerate: boolean) => {
    setLoading(true)
    setError(false)
    try {
      const response = await fetch("/api/ai/hoje", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate }),
      })
      if (!response.ok) {
        throw new Error(`Falha ao carregar o Hoje: ${response.status}`)
      }
      const next = parseBriefingResponse(await response.json())
      if (!next) throw new Error("Resposta inválida ao carregar o Hoje.")
      setBriefing({
        ...next,
        items: next.items.filter(
          (item) => !dismissedKeys.current.has(item.signalId),
        ),
      })
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  // Sem cache, ou com o fallback determinístico, o cartão pede a versão da
  // rota uma única vez: ela decide entre cache, IA e fallback.
  useEffect(() => {
    if (autoLoaded.current) return
    if (initial && initial.source !== "fallback") return
    autoLoaded.current = true
    void load(false)
  }, [initial, load])

  const briefingId = briefing?.briefingId ?? null

  useEffect(() => {
    if (!briefingId || viewedBriefingId.current === briefingId) return
    viewedBriefingId.current = briefingId
    void recordBriefingFeedbackAction({ briefingId, action: "viewed" })
  }, [briefingId])

  // Uma dispensa feita antes de o briefing existir não tem id para gravar. Ela
  // fica na fila e é reenviada assim que a rota devolve o id do briefing.
  useEffect(() => {
    if (!briefingId || pendingDismissals.current.size === 0) return
    const itemKeys = [...pendingDismissals.current]
    pendingDismissals.current.clear()
    for (const itemKey of itemKeys) {
      void recordBriefingFeedbackAction({
        briefingId,
        itemKey,
        action: "dismissed",
      })
    }
  }, [briefingId])

  function dismiss(item: TodayBriefingItem) {
    dismissedKeys.current.add(item.signalId)
    setBriefing((current) =>
      current
        ? {
            ...current,
            items: current.items.filter(
              (entry) => entry.signalId !== item.signalId,
            ),
          }
        : current,
    )
    if (briefingId) {
      void recordBriefingFeedbackAction({
        briefingId,
        itemKey: item.signalId,
        action: "dismissed",
      })
      return
    }
    pendingDismissals.current.add(item.signalId)
  }

  function registerClick(item: TodayBriefingItem) {
    void recordBriefingFeedbackAction({
      briefingId,
      itemKey: item.signalId,
      action: "clicked",
    })
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="text-primary size-4" />
          Hoje
        </CardTitle>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void load(true)}
          disabled={loading}
        >
          <RefreshCw className={cn(loading && "animate-spin")} />
          {loading ? "Atualizando..." : "Atualizar"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="text-destructive">{LOAD_ERROR}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void load(false)}
              disabled={loading}
            >
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {!briefing && loading ? (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only">Carregando o Hoje...</span>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : null}

        {briefing ? (
          <>
            <p className="text-sm">{briefing.summary}</p>
            {briefing.source === "fallback" ? (
              <p className="text-muted-foreground text-xs">{FALLBACK_NOTE}</p>
            ) : null}
            {briefing.items.length > 0 ? (
              <ul className="divide-y">
                {briefing.items.map((item) => (
                  <li
                    key={item.signalId}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium">{item.title}</p>
                      {item.facts.length > 0 ? (
                        <ul className="text-muted-foreground space-y-0.5 text-xs">
                          {item.facts.map((fact, index) => (
                            <li key={`${item.signalId}-${index}`}>{fact}</li>
                          ))}
                        </ul>
                      ) : null}
                      <p className="text-sm">{item.why}</p>
                      <p className="text-muted-foreground text-xs">
                        {item.nextStep}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Link
                        href={item.url}
                        onClick={() => registerClick(item)}
                        className={buttonVariants({
                          variant: "outline",
                          size: "xs",
                        })}
                      >
                        <ExternalLink />
                        Abrir
                      </Link>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => dismiss(item)}
                      >
                        <X />
                        Dispensar
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
