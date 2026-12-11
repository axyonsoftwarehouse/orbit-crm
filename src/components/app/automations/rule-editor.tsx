"use client"

import { useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import type { AutomationDefinition } from "@/lib/ai/automations"
import { saveAutomationRule } from "@/server/actions/automations"

type Compiled = {
  name: string
  canonical: string
  definition: AutomationDefinition
}

/**
 * Duas etapas: descrever em português e revisar a regra estruturada. A
 * regra nasce sempre em `suggest`; ligar em `act` é outro passo.
 */
export function RuleEditor({
  canUseTenantScope = false,
}: {
  canUseTenantScope?: boolean
}) {
  const t = useTranslations("automacoes")
  const [text, setText] = useState("")
  const [scope, setScope] = useState<"user" | "tenant">("user")
  const [compiled, setCompiled] = useState<Compiled | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  async function compile() {
    setError(null)
    const response = await fetch("/api/ai/automacoes/compilar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, scope }),
    })
    if (!response.ok) {
      setError(t("compileFailed"))
      return
    }
    setCompiled((await response.json()) as Compiled)
  }

  function save() {
    if (!compiled) return
    startTransition(async () => {
      const result = await saveAutomationRule({
        name: compiled.name,
        description: text,
        scope,
        dailyLimit: 20,
        definition: compiled.definition,
      })
      setError(result.ok ? null : t("saveFailed"))
      if (result.ok) {
        setText("")
        setCompiled(null)
      }
    })
  }

  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      <h2 className="text-base font-medium">{t("newRule")}</h2>
      {canUseTenantScope ? (
        <label className="block text-sm" htmlFor="automation-scope">
          {t("scopeLabel")}
          <select
            id="automation-scope"
            className="bg-background mt-1 block w-full rounded-md border p-2 text-sm"
            value={scope}
            onChange={(event) =>
              setScope(event.target.value === "tenant" ? "tenant" : "user")
            }
          >
            <option value="user">{t("scopeUser")}</option>
            <option value="tenant">{t("scopeTenant")}</option>
          </select>
        </label>
      ) : null}
      <label className="block text-sm" htmlFor="automation-text">
        {t("describe")}
      </label>
      <textarea
        id="automation-text"
        className="bg-background min-h-24 w-full rounded-md border p-2 text-sm"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t("describePlaceholder")}
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-md border px-3 py-1.5 text-sm"
          onClick={compile}
          disabled={text.trim().length < 10}
        >
          {t("compile")}
        </button>
        {compiled ? (
          <button
            type="button"
            className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-sm"
            onClick={save}
            disabled={pending}
          >
            {t("save")}
          </button>
        ) : null}
      </div>

      {compiled ? (
        <div className="bg-muted/40 space-y-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{compiled.name}</p>
          <p>{compiled.canonical}</p>
          <p className="text-muted-foreground">{t("suggestNote")}</p>
        </div>
      ) : null}

      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </section>
  )
}
