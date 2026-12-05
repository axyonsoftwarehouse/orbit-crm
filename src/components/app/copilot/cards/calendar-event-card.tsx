"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import type { ProposeCalendarEventInput } from "@/lib/ai/copilot-schemas"
import { confirmCalendarEventAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField, TextField } from "./field"

export function CalendarEventCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeCalendarEventInput> }) {
  const t = useTranslations("copilot.cards.event")
  const [title, setTitle] = useState(input.title ?? "")
  const [startAt, setStartAt] = useState(input.start_at ?? "")
  const [endAt, setEndAt] = useState(input.end_at ?? "")
  const [description, setDescription] = useState(input.description ?? "")

  return (
    <CardFrame
      title={t("title")}
      base={base}
      confirm={confirmCalendarEventAction}
      buildFields={() =>
        compact({
          ...input,
          title,
          start_at: startAt,
          end_at: endAt,
          description,
        })
      }
    >
      <TextField label={t("name")} value={title} onChange={setTitle} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("start")}
          type="datetime-local"
          value={startAt}
          onChange={setStartAt}
        />
        <TextField
          label={t("end")}
          type="datetime-local"
          value={endAt}
          onChange={setEndAt}
        />
      </div>
      <AreaField
        label={t("description")}
        value={description}
        onChange={setDescription}
      />
    </CardFrame>
  )
}
