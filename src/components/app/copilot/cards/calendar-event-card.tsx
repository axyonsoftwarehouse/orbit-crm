"use client"

import { useState } from "react"
import type { ProposeCalendarEventInput } from "@/lib/ai/copilot-schemas"
import { confirmCalendarEventAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField, TextField } from "./field"

export function CalendarEventCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeCalendarEventInput> }) {
  const [title, setTitle] = useState(input.title ?? "")
  const [startAt, setStartAt] = useState(input.start_at ?? "")
  const [endAt, setEndAt] = useState(input.end_at ?? "")
  const [description, setDescription] = useState(input.description ?? "")

  return (
    <CardFrame
      title="Novo compromisso"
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
      <TextField label="Título" value={title} onChange={setTitle} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Início"
          type="datetime-local"
          value={startAt}
          onChange={setStartAt}
        />
        <TextField
          label="Fim"
          type="datetime-local"
          value={endAt}
          onChange={setEndAt}
        />
      </div>
      <AreaField
        label="Descrição"
        value={description}
        onChange={setDescription}
      />
    </CardFrame>
  )
}
