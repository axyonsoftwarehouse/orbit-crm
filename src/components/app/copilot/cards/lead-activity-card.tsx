"use client"

import { useState } from "react"
import { LEAD_ACTIVITY_TYPES } from "@/lib/lead-activity"
import type { ProposeLeadActivityInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadActivityAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { labelText, useCardLabels } from "./use-card-labels"
import { AreaField, SelectField, TextField } from "./field"

const TYPE_OPTIONS = Object.entries(LEAD_ACTIVITY_TYPES).map(
  ([value, { label }]) => ({ value, label }),
)

export function LeadActivityCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadActivityInput> }) {
  const labels = useCardLabels({
    leadId: input.lead_id,
    enabled: base.state !== "output-available",
  })
  const [type, setType] = useState<string>(input.type ?? "note")
  const [description, setDescription] = useState(input.description ?? "")
  const [nextAt, setNextAt] = useState(input.next_step_at ?? "")
  const [nextNote, setNextNote] = useState(input.next_step_note ?? "")

  return (
    <CardFrame
      title="Registrar atividade"
      base={base}
      confirm={confirmLeadActivityAction}
      buildFields={() =>
        compact({
          ...input,
          type,
          description,
          next_step_at: nextAt,
          next_step_note: nextNote,
        })
      }
    >
      <p>Lead: {labelText(labels?.leadName)}</p>
      <SelectField
        label="Tipo"
        value={type}
        onChange={setType}
        options={TYPE_OPTIONS}
      />
      <AreaField
        label="Descrição"
        value={description}
        onChange={setDescription}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Próximo passo em"
          type="datetime-local"
          value={nextAt}
          onChange={setNextAt}
        />
        <TextField
          label="Nota do próximo passo"
          value={nextNote}
          onChange={setNextNote}
        />
      </div>
    </CardFrame>
  )
}
