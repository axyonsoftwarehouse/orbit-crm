"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { LEAD_ACTIVITY_TYPES, type LeadActivityType } from "@/lib/lead-activity"
import type { ProposeLeadActivityInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadActivityAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { labelText, useCardLabels } from "./use-card-labels"
import { AreaField, SelectField, TextField } from "./field"

export function LeadActivityCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadActivityInput> }) {
  const t = useTranslations("copilot.cards.leadActivity")
  const ta = useTranslations("leads.activity.types")
  const labels = useCardLabels({
    leadId: input.lead_id,
    enabled: base.state !== "output-available",
  })
  const [type, setType] = useState<string>(input.type ?? "note")
  const [description, setDescription] = useState(input.description ?? "")
  const [nextAt, setNextAt] = useState(input.next_step_at ?? "")
  const [nextNote, setNextNote] = useState(input.next_step_note ?? "")

  const typeOptions = (
    Object.keys(LEAD_ACTIVITY_TYPES) as LeadActivityType[]
  ).map((value) => ({ value, label: ta(value) }))

  return (
    <CardFrame
      title={t("title")}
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
      <p>{t("lead", { name: labelText(labels?.leadName) })}</p>
      <SelectField
        label={t("type")}
        value={type}
        onChange={setType}
        options={typeOptions}
      />
      <AreaField
        label={t("description")}
        value={description}
        onChange={setDescription}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("nextStepAt")}
          type="datetime-local"
          value={nextAt}
          onChange={setNextAt}
        />
        <TextField
          label={t("nextStepNote")}
          value={nextNote}
          onChange={setNextNote}
        />
      </div>
    </CardFrame>
  )
}
