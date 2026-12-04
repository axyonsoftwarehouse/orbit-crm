"use client"

import type { ProposeLeadStatusChangeInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadStatusAction } from "@/server/actions/copilot-cards"
import { CardFrame, type CardBaseProps } from "./card-frame"
import { labelText, useCardLabels } from "./use-card-labels"

export function LeadStatusCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadStatusChangeInput> }) {
  const labels = useCardLabels({
    leadId: input.lead_id,
    statusId: input.status_id,
    enabled: base.state !== "output-available",
  })
  return (
    <CardFrame
      title="Mudar etapa do lead"
      base={base}
      confirm={confirmLeadStatusAction}
      buildFields={() => input}
    >
      <p>Lead: {labelText(labels?.leadName)}</p>
      <p>Nova etapa: {labelText(labels?.statusName)}</p>
    </CardFrame>
  )
}
