"use client"

import { useState } from "react"
import type { CopilotTaskInput } from "@/lib/ai/copilot-schemas"
import { confirmTaskAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField, SelectField, TextField } from "./field"

const PRIORITIES = [
  { value: "1", label: "Baixa" },
  { value: "2", label: "Média" },
  { value: "3", label: "Alta" },
  { value: "4", label: "Urgente" },
]

export function TaskCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<CopilotTaskInput> }) {
  const [name, setName] = useState(input.name ?? "")
  const [description, setDescription] = useState(input.description ?? "")
  const [dueDate, setDueDate] = useState(input.due_date ?? "")
  const [priority, setPriority] = useState(String(input.priority ?? 2))

  return (
    <CardFrame
      title="Nova tarefa"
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
      <TextField label="Título" value={name} onChange={setName} />
      <AreaField
        label="Descrição"
        value={description}
        onChange={setDescription}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Prazo"
          type="date"
          value={dueDate}
          onChange={setDueDate}
        />
        <SelectField
          label="Prioridade"
          value={priority}
          onChange={setPriority}
          options={PRIORITIES}
        />
      </div>
    </CardFrame>
  )
}
