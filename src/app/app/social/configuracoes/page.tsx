import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { getMemberships } from "@/lib/auth"
import { getActiveTenant } from "@/lib/tenant"
import { isManager } from "@/server/permissions"
import { getSocialSettings } from "@/server/queries/social"
import { SocialSettingsForm } from "./social-settings-form"

export default async function SocialSettingsPage() {
  const memberships = await getMemberships()
  const active = await getActiveTenant(memberships)
  if (!active) return null
  if (!isManager(active.role)) redirect("/app/social")

  const [t, settings] = await Promise.all([
    getTranslations("social.settings"),
    getSocialSettings(active.tenantId),
  ])

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>
      <SocialSettingsForm approvalRequired={settings.approval_required} />
    </div>
  )
}
