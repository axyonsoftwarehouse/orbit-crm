import Link from "next/link"
import { LinkPending } from "@/components/app/link-pending"
import { getTranslations } from "next-intl/server"
import { cn } from "@/lib/utils"
import { getMemberships, getProfile } from "@/lib/auth"
import { assistantGlobalEnabled } from "@/lib/env"
import { getActiveTenant } from "@/lib/tenant"
import { listTags } from "@/server/queries/tags"
import { listCustomFieldDefinitionsAll } from "@/server/queries/custom-fields"
import { listEmailLog, listEmailTemplates } from "@/server/queries/email"
import { listLeadSources } from "@/server/queries/leads"
import { listPendingInvitations, listTeamMembers } from "@/server/queries/team"
import { getAssistantSettings } from "@/server/queries/assistant-settings"
import { DEFAULT_PREFS } from "@/lib/user-prefs"
import { getUserPrefs } from "@/server/queries/user-prefs"
import { TagsSection } from "./tags-section"
import { CustomFieldsSection } from "./custom-fields-section"
import { CompanySettingsForm } from "./company-settings-form"
import { TeamSection } from "./team-section"
import { NotificationPrefsForm } from "./notification-prefs-form"
import { PushSection } from "./push-section"
import { getVapidConfig } from "@/server/push/config"
import { listMyDevices } from "@/server/queries/push"
import { EmailSection } from "./email-section"
import { WebToLeadForm } from "./web-to-lead-form"
import { checkAiBudget } from "@/server/ai/usage"
import { AssistantSettingsForm } from "./assistant-settings-form"
import { ProfilePrefsForm } from "./profile-prefs-form"

const TAB_KEYS = [
  "perfil",
  "empresa",
  "equipe",
  "tags",
  "campos",
  "notificacoes",
  "email",
  "captacao",
  "assistente",
] as const

export default async function ConfiguracoesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const { tab = "empresa" } = await searchParams
  const t = await getTranslations("settings")
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  const profile = await getProfile()
  if (!active) return null

  const canManage = ["owner", "admin"].includes(active.role)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      <div className="flex flex-wrap gap-1 border-b">
        {TAB_KEYS.map((key) => (
          <Link
            key={key}
            href={`/app/configuracoes?tab=${key}`}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === key
                ? "border-primary text-primary font-medium"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t(`tabs.${key}`)}
            <LinkPending />
          </Link>
        ))}
      </div>

      {tab === "perfil" ? (
        <ProfileContent userId={profile?.id ?? null} />
      ) : tab === "equipe" ? (
        <TeamContent tenantId={active.tenant.id} canManage={canManage} />
      ) : tab === "tags" ? (
        <TagsContent tenantId={active.tenant.id} />
      ) : tab === "campos" ? (
        <CustomFieldsContent tenantId={active.tenant.id} />
      ) : tab === "notificacoes" ? (
        <NotificationsContent
          userId={profile?.id ?? null}
          notifyEmail={profile?.notify_email ?? true}
        />
      ) : tab === "email" ? (
        <EmailContent tenantId={active.tenant.id} canManage={canManage} />
      ) : tab === "captacao" ? (
        <WebToLeadContent
          tenantId={active.tenant.id}
          slug={active.tenant.slug}
          enabled={active.tenant.webToLeadEnabled}
          sourceId={active.tenant.webToLeadSourceId}
          canManage={canManage}
        />
      ) : tab === "assistente" ? (
        <AssistantContent tenantId={active.tenant.id} canManage={canManage} />
      ) : (
        <CompanySettingsForm
          name={active.tenant.name}
          primaryColor={active.tenant.primaryColor}
          logoUrl={active.tenant.logoUrl}
          currency={active.tenant.currency}
          invoicePrefix={active.tenant.invoicePrefix}
          estimatePrefix={active.tenant.estimatePrefix}
          ticketPrefix={active.tenant.ticketPrefix}
          canEdit={canManage}
        />
      )}
    </div>
  )
}

async function ProfileContent({ userId }: { userId: string | null }) {
  if (!userId) return null
  const prefs = await getUserPrefs(userId)
  return (
    <ProfilePrefsForm
      prefs={prefs}
      timeZones={Intl.supportedValuesOf("timeZone")}
    />
  )
}

async function NotificationsContent({
  userId,
  notifyEmail,
}: {
  userId: string | null
  notifyEmail: boolean
}) {
  const [devices, prefs] = await Promise.all([
    listMyDevices(),
    userId ? getUserPrefs(userId) : Promise.resolve(null),
  ])
  return (
    <div className="space-y-6">
      <PushSection
        vapidPublicKey={getVapidConfig()?.publicKey ?? null}
        devices={devices}
        timeZone={prefs?.timeZone ?? DEFAULT_PREFS.timeZone}
      />
      <NotificationPrefsForm notifyEmail={notifyEmail} />
    </div>
  )
}

async function TeamContent({
  tenantId,
  canManage,
}: {
  tenantId: string
  canManage: boolean
}) {
  const [members, invitations] = await Promise.all([
    listTeamMembers(tenantId),
    canManage ? listPendingInvitations(tenantId) : Promise.resolve([]),
  ])
  return (
    <TeamSection
      members={members}
      invitations={invitations}
      canManage={canManage}
    />
  )
}

async function TagsContent({ tenantId }: { tenantId: string }) {
  const tags = await listTags(tenantId)
  return <TagsSection tags={tags} />
}

async function CustomFieldsContent({ tenantId }: { tenantId: string }) {
  const definitions = await listCustomFieldDefinitionsAll(tenantId)
  return <CustomFieldsSection definitions={definitions} />
}

async function EmailContent({
  tenantId,
  canManage,
}: {
  tenantId: string
  canManage: boolean
}) {
  const [templates, log] = await Promise.all([
    listEmailTemplates(tenantId),
    listEmailLog(tenantId),
  ])
  return <EmailSection templates={templates} log={log} canManage={canManage} />
}

async function WebToLeadContent({
  tenantId,
  slug,
  enabled,
  sourceId,
  canManage,
}: {
  tenantId: string
  slug: string
  enabled: boolean
  sourceId: string | null
  canManage: boolean
}) {
  const sources = await listLeadSources(tenantId)
  return (
    <WebToLeadForm
      enabled={enabled}
      sourceId={sourceId}
      slug={slug}
      sources={sources.map((source) => ({
        id: source.id,
        name: source.name,
      }))}
      canManage={canManage}
    />
  )
}

async function AssistantContent({
  tenantId,
  canManage,
}: {
  tenantId: string
  canManage: boolean
}) {
  const [settings, budget] = await Promise.all([
    getAssistantSettings(tenantId),
    canManage ? checkAiBudget(tenantId) : Promise.resolve(null),
  ])
  return (
    <div className="space-y-6">
      <AssistantSettingsForm
        enabled={settings?.enabled ?? false}
        chatEnabled={settings?.chatEnabled ?? false}
        monthlyBudgetUsd={settings?.monthlyBudgetUsd ?? 30}
        spentUsd={budget?.spentUsd ?? null}
        canManage={canManage}
        globalEnabled={assistantGlobalEnabled()}
      />
    </div>
  )
}
