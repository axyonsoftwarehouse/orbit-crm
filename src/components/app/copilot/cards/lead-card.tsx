"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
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
  const t = useTranslations("copilot.cards.lead")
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
      title={t("title")}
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
        <TextField label={t("name")} value={name} onChange={setName} />
        <TextField label={t("company")} value={company} onChange={setCompany} />
        <TextField
          label={t("email")}
          type="email"
          value={email}
          onChange={setEmail}
        />
        <TextField
          label={t("phone")}
          type="tel"
          value={phone}
          onChange={setPhone}
        />
        <TextField label={t("city")} value={city} onChange={setCity} />
        <TextField label={t("value")} value={value} onChange={setValue} />
      </div>
      <AreaField
        label={t("notes")}
        value={description}
        onChange={setDescription}
      />
    </CardFrame>
  )
}
