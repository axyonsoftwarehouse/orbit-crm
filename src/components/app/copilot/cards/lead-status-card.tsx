"use client"

import { useTranslations } from "next-intl"
import type { ProposeLeadStatusChangeInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadStatusAction } from "@/server/actions/copilot-cards"
import { CardFrame, type CardBaseProps } from "./card-frame"
import { labelText, useCardLabels } from "./use-card-labels"

export function LeadStatusCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadStatusChangeInput> }) {
  const t = useTranslations("copilot.cards.leadStatus")
  const labels = useCardLabels({
    leadId: input.lead_id,
    statusId: input.status_id,
    enabled: base.state !== "output-available",
  })
  return (
    <CardFrame
      title={t("title")}
      base={base}
      confirm={confirmLeadStatusAction}
      buildFields={() => input}
    >
      <p>{t("lead", { name: labelText(labels?.leadName) })}</p>
      <p>{t("newStatus", { status: labelText(labels?.statusName) })}</p>
    </CardFrame>
  )
}
