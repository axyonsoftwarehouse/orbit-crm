"use client"

import { useTranslations } from "next-intl"
import { EntityAssistant } from "./entity-assistant"
import type { AssistantModelId } from "@/lib/ai/models"
import type { AssistantMember, AssistantProject } from "./task-proposal-card"

export function ClientAssistant({
  companyId,
  enabled,
  projects,
  members,
  currentUserId,
  defaultModel,
}: {
  companyId: string
  enabled: boolean
  projects: AssistantProject[]
  members: AssistantMember[]
  currentUserId: string
  defaultModel: AssistantModelId
}) {
  const t = useTranslations("copilot.entity")
  return (
    <EntityAssistant
      api="/api/ai/cliente"
      body={{ companyId }}
      enabled={enabled}
      intro={t("clientIntro")}
      placeholder={t("clientPlaceholder")}
      tasks={{ companyId, projects, members, currentUserId }}
      defaultModel={defaultModel}
    />
  )
}
