"use client"

import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { HelpCircle } from "lucide-react"
import { driver, type DriveStep } from "driver.js"
import { Button } from "@/components/ui/button"
import { getTourSteps } from "@/lib/tours/definitions"

export function GuidedTourButton() {
  const pathname = usePathname()
  const t = useTranslations("tours")

  function startTour() {
    const definitions = getTourSteps(pathname)
    const steps: DriveStep[] = definitions.map((step) => {
      const element =
        step.selector && document.querySelector(step.selector)
          ? step.selector
          : undefined
      return {
        ...(element ? { element } : {}),
        popover: {
          title: t(`steps.${step.key}.title`),
          description: t(`steps.${step.key}.description`),
          ...(element && step.side ? { side: step.side } : {}),
        },
      }
    })

    const tour = driver({
      showProgress: true,
      allowClose: true,
      smoothScroll: true,
      popoverClass: "orbit-tour-popover",
      nextBtnText: t("next"),
      prevBtnText: t("prev"),
      doneBtnText: t("done"),
      progressText: t("progress", {
        current: "{{current}}",
        total: "{{total}}",
      }),
      steps,
    })

    tour.drive()
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      data-tour="tour-trigger"
      onClick={startTour}
      aria-label={t("buttonAria")}
      title={t("buttonAria")}
      className="text-muted-foreground hover:text-foreground gap-1.5"
    >
      <HelpCircle className="size-4" />
      <span className="hidden lg:inline">{t("button")}</span>
    </Button>
  )
}
