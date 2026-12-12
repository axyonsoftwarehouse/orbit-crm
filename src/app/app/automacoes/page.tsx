import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { describeDefinition } from "@/lib/ai/automations"
import { getUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { getActiveMembership } from "@/lib/tenant"
import type { AutomationEntity } from "@/server/automations/engine"
import {
  isAutomationsEnabled,
  listPendingSuggestions,
  listRules,
} from "@/server/queries/automations"
import { AutomationStatus } from "@/components/app/automations/automation-status"
import { PendingSuggestions } from "@/components/app/automations/pending-suggestions"
import { RuleActions } from "@/components/app/automations/rule-actions"
import { RuleEditor } from "@/components/app/automations/rule-editor"
import { RuleList } from "@/components/app/automations/rule-list"

export const dynamic = "force-dynamic"

const ENTITY_URLS: Record<AutomationEntity, string> = {
  task: "/app/tarefas",
  project: "/app/projetos",
  invoice: "/app/faturas",
  contract: "/app/contratos",
  lead: "/app/leads",
  ticket: "/app/tickets",
  time: "/app/timesheet",
}

export default async function AutomacoesPage() {
  const user = await getUser()
  const active = await getActiveMembership()
  if (!user || !active) notFound()

  const supabase = await createClient()
  const t = await getTranslations("automacoes")
  const canManage = active.role === "owner" || active.role === "admin"
  const enabled = await isAutomationsEnabled(active.tenantId, supabase)

  const header = (
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
    </header>
  )

  if (!enabled) {
    return (
      <div className="space-y-6">
        {header}
        <AutomationStatus enabled={false} canManage={canManage} />
      </div>
    )
  }

  const [rules, pending] = await Promise.all([
    listRules({
      tenantId: active.tenantId,
      userId: user.id,
      role: active.role,
      client: supabase,
    }),
    listPendingSuggestions({
      tenantId: active.tenantId,
      client: supabase,
      limit: 10,
    }),
  ])

  const ruleViews = rules.map((rule) => ({
    id: rule.id,
    name: rule.name,
    canonical: describeDefinition(rule.definition),
    status: rule.status,
    mode: rule.mode,
    dailyLimit: rule.dailyLimit,
  }))

  const suggestionViews = pending.map((suggestion) => ({
    id: suggestion.id,
    action: suggestion.action,
    title: t("suggestionTitle", {
      action: suggestion.action,
      entity: suggestion.entityType,
    }),
    url:
      suggestion.entityType === "time"
        ? ENTITY_URLS.time
        : `${ENTITY_URLS[suggestion.entityType]}/${suggestion.entityId}`,
  }))

  return (
    <div className="space-y-6">
      {header}

      <AutomationStatus enabled canManage={canManage} />
      <RuleEditor canUseTenantScope={canManage} />
      <PendingSuggestions suggestions={suggestionViews} />

      <section className="space-y-3">
        <h2 className="text-base font-medium">{t("rulesTitle")}</h2>
        <RuleList
          rules={ruleViews}
          actions={(rule) => (
            <RuleActions
              rule={{ id: rule.id, status: rule.status, mode: rule.mode }}
              canManage={canManage}
            />
          )}
          texts={{
            empty: t("empty"),
            daily: t("dailyLimit"),
            paused: t("paused"),
            suggesting: t("modeSuggesting"),
            acting: t("modeActing"),
          }}
        />
      </section>
    </div>
  )
}
