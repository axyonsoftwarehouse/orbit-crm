"use client"

import { useState } from "react"
import type { ProposeLeadInput } from "@/lib/ai/copilot-schemas"
import { confirmLeadAction } from "@/server/actions/copilot-cards"
import { CardFrame, compact, type CardBaseProps } from "./card-frame"
import { AreaField, TextField } from "./field"

/** Número do campo (aceita vírgula); inválido ou negativo é descartado. */
function parseValue(raw: string): number | undefined {
  if (raw.trim() === "") return undefined
  const n = Number(raw.replace(",", "."))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

export function LeadCard({
  input,
  ...base
}: CardBaseProps & { input: Partial<ProposeLeadInput> }) {
  const [name, setName] = useState(input.name ?? "")
  const [company, setCompany] = useState(input.company ?? "")
  const [email, setEmail] = useState(input.email ?? "")
  const [phone, setPhone] = useState(input.phone ?? "")
  const [city, setCity] = useState(input.city ?? "")
  const [value, setValue] = useState(
    input.value === undefined ? "" : String(input.value),
  )
  const [description, setDescription] = useState(input.description ?? "")

  return (
    <CardFrame
      title="Novo lead"
      base={base}
      confirm={confirmLeadAction}
      buildFields={() =>
        compact({
          ...input,
          name,
          company,
          email,
          phone,
          city,
          value: parseValue(value),
          description,
        })
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Nome" value={name} onChange={setName} />
        <TextField label="Empresa" value={company} onChange={setCompany} />
        <TextField
          label="E-mail"
          type="email"
          value={email}
          onChange={setEmail}
        />
        <TextField
          label="Telefone"
          type="tel"
          value={phone}
          onChange={setPhone}
        />
        <TextField label="Cidade" value={city} onChange={setCity} />
        <TextField label="Valor" value={value} onChange={setValue} />
      </div>
      <AreaField
        label="Observações"
        value={description}
        onChange={setDescription}
      />
    </CardFrame>
  )
}
