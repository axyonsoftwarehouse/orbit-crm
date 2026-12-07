import Link from "next/link"
import { getTranslations } from "next-intl/server"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { AppSidebar } from "@/components/app/app-sidebar"
import { ThemeToggle } from "@/components/app/theme-toggle"
import { CommandPalette } from "@/components/app/command-palette"
import { ServiceWorkerRegister } from "@/components/app/service-worker-register"
import { NewMenu } from "@/components/app/new-menu"
import { UserMenu } from "@/components/app/user-menu"
import { NotificationsBell } from "@/components/app/notifications-bell"
import { PortalLanguageSwitcher as LanguageSwitcher } from "@/components/portal/portal-language-switcher"
import { GuidedTourButton } from "@/components/app/guided-tour-button"
import { listNotifications, unreadCount } from "@/server/queries/notifications"
import { getActiveTenant } from "@/lib/tenant"
import { getMemberships, getProfile, requireUser } from "@/lib/auth"
import { SignOutButton } from "@/components/app/sign-out-button"
import { isCopilotEnabled } from "@/server/queries/copilot-gate"

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await requireUser()
  const t = await getTranslations("nav.noTenant")
  const [profile, memberships] = await Promise.all([
    getProfile(),
    getMemberships(),
  ])
  const active = await getActiveTenant(memberships)

  const [notifications, unread, copilotEnabled] = active
    ? await Promise.all([
        listNotifications(active.tenant.id, user.id),
        unreadCount(active.tenant.id, user.id),
        isCopilotEnabled(active.tenant.id),
      ])
    : [[], 0, false]

  if (!active) {
    return (
      <div className="flex min-h-svh items-center justify-center p-4">
        <div className="max-w-sm space-y-4 text-center">
          <h1 className="text-lg font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("description")}</p>
          {profile?.is_super_admin ? (
            <Button nativeButton={false} render={<Link href="/plataforma" />}>
              {t("goPlatform")}
            </Button>
          ) : null}
          <SignOutButton />
        </div>
      </div>
    )
  }

  const primary = /^#[0-9a-fA-F]{6}$/.test(active.tenant.primaryColor ?? "")
    ? (active.tenant.primaryColor as string)
    : null
  const brandingStyle = primary
    ? ({
        "--primary": primary,
        "--primary-foreground": "#ffffff",
        "--ring": primary,
        "--accent": `${primary}14`,
        "--accent-foreground": primary,
        "--sidebar-primary": primary,
        "--sidebar-accent": `${primary}14`,
        "--sidebar-accent-foreground": primary,
        "--sidebar-ring": primary,
        "--chart-1": primary,
      } as React.CSSProperties)
    : undefined

  return (
    <SidebarProvider style={brandingStyle}>
      <ServiceWorkerRegister />
      <AppSidebar
        memberships={memberships}
        activeTenantId={active.tenant.id}
        isSuperAdmin={profile?.is_super_admin ?? false}
        copilotEnabled={copilotEnabled}
      />
      <SidebarInset className="min-w-0">
        <header className="bg-background/80 flex h-16 shrink-0 items-center gap-2 border-b px-3 backdrop-blur sm:gap-3 sm:px-4 md:px-6">
          <SidebarTrigger />
          <Separator
            orientation="vertical"
            className="hidden data-[orientation=vertical]:h-5 sm:block"
          />
          {active.tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={active.tenant.logoUrl}
              alt={active.tenant.name}
              className="h-6 w-auto max-w-20 min-w-0 object-contain sm:max-w-none"
            />
          ) : null}
          <span className="font-heading min-w-0 truncate text-sm font-semibold">
            {active.tenant.name}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <GuidedTourButton />
            <div data-tour="command-search">
              <CommandPalette copilotEnabled={copilotEnabled} />
            </div>
            <div data-tour="new-menu">
              <NewMenu />
            </div>
            <div data-tour="notifications-bell">
              <NotificationsBell
                notifications={notifications}
                unread={unread}
              />
            </div>
            <div className="hidden lg:block">
              <LanguageSwitcher />
            </div>
            <ThemeToggle />
            <UserMenu profile={profile} email={user.email ?? null} />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
