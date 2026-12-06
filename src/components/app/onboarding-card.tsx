"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, CheckCircle2, Circle, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type OnboardingStepKey = "brand" | "client" | "project" | "invoice"

export type OnboardingStep = {
  key: OnboardingStepKey
  done: boolean
  href: string
}

function storageKey(tenantId: string) {
  return `orbit_onboarding_dismissed_${tenantId}`
}

export function OnboardingCard({
  tenantId,
  steps,
}: {
  tenantId: string
  steps: OnboardingStep[]
}) {
  const t = useTranslations("home.onboarding")
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(storageKey(tenantId)) === "1") {
        setDismissed(true)
      }
    } catch {
      // localStorage indisponível (ex.: aba privada restrita)
    }
  }, [tenantId])

  const doneCount = steps.filter((step) => step.done).length
  if (dismissed || steps.length === 0 || doneCount === steps.length) {
    return null
  }

  const pct = Math.round((doneCount / steps.length) * 100)

  function handleDismiss() {
    setDismissed(true)
    try {
      window.localStorage.setItem(storageKey(tenantId), "1")
    } catch {
      // ignora erro de quota/privacidade
    }
  }

  return (
    <Card className="border-primary/20 bg-primary/[0.02]">
      <CardHeader className="flex-row items-start justify-between gap-4 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="text-primary size-4" />
            {t("title")}
          </CardTitle>
          <p className="text-muted-foreground text-xs">
            {t("progress", { done: doneCount, total: steps.length })}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-7 shrink-0"
          aria-label={t("dismiss")}
          onClick={handleDismiss}
        >
          <X className="size-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="bg-primary h-full rounded-full transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <Link
              key={step.key}
              href={step.href}
              className={cn(
                "bg-card hover:border-primary/40 flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                step.done && "opacity-70",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                {step.done ? (
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="text-muted-foreground size-4 shrink-0" />
                )}
                <span
                  className={cn(
                    "truncate font-medium",
                    step.done && "text-muted-foreground line-through",
                  )}
                >
                  {t(`steps.${step.key}`)}
                </span>
              </span>
              {!step.done ? (
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              ) : null}
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
