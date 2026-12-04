"use client"

import type { ProposeLeadStatusChangeInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadStatusAction } from "@/server/actions/copilot-cards"
import { CardFrame, type CardBaseProps } from "./card-frame"

export function LeadStatusCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadStatusChangeInput> }) {
  return (
    <CardFrame
      title="Mudar etapa do lead"
      base={base}
      confirm={confirmLeadStatusAction}
      buildFields={() => input}
    >
      <p>O Copiloto propõe mudar a etapa deste lead. Confirme para aplicar.</p>
    </CardFrame>
  )
}
