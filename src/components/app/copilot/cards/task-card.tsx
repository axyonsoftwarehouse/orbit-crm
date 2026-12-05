"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import type { CopilotTaskInput } from "@/lib/ai/copilot-schemas"
import { statusLabel } from "@/lib/i18n/status"
import { confirmTaskAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField, SelectField, TextField } from "./field"

const PRIORITY_VALUES = ["1", "2", "3", "4"] as const

export function TaskCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<CopilotTaskInput> }) {
  const t = useTranslations("copilot.cards.task")
  const ts = useTranslations("status")
  const [name, setName] = useState(input.name ?? "")
  const [description, setDescription] = useState(input.description ?? "")
  const [dueDate, setDueDate] = useState(input.due_date ?? "")
  const [priority, setPriority] = useState(String(input.priority ?? 2))

  const priorities = PRIORITY_VALUES.map((value) => ({
    value,
    label: statusLabel(ts, "taskPriority", value),
  }))

  return (
    <CardFrame
      title={t("title")}
      base={base}
      confirm={confirmTaskAction}
      buildFields={() =>
        compact({
          ...input,
          name,
          description,
          due_date: dueDate,
          priority: Number(priority),
        })
      }
    >
      <TextField label={t("name")} value={name} onChange={setName} />
      <AreaField
        label={t("description")}
        value={description}
        onChange={setDescription}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t("dueDate")}
          type="date"
          value={dueDate}
          onChange={setDueDate}
        />
        <SelectField
          label={t("priority")}
          value={priority}
          onChange={setPriority}
          options={priorities}
        />
      </div>
    </CardFrame>
  )
}
