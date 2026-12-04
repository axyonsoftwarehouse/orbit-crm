import Link from "next/link"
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
import { listNotifications, unreadCount } from "@/server/queries/notifications"
import { getActiveTenant } from "@/lib/tenant"
import { getMemberships, getProfile, requireUser } from "@/lib/auth"
import { signOutAction } from "@/server/actions/auth"
import { isCopilotEnabled } from "@/server/queries/copilot-gate"

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await requireUser()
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
          <h1 className="text-lg font-semibold">Nenhuma empresa vinculada</h1>
          <p className="text-muted-foreground text-sm">
            Sua conta ainda não está associada a uma empresa. Peça ao
            administrador da plataforma para convidá-lo.
          </p>
          {profile?.is_super_admin ? (
            <Button nativeButton={false} render={<Link href="/plataforma" />}>
              Ir para a plataforma
            </Button>
          ) : null}
          <form action={signOutAction}>
            <Button type="submit" variant="outline">
              Sair
            </Button>
          </form>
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
      <SidebarInset>
        <header className="bg-background/80 flex h-16 shrink-0 items-center gap-3 border-b px-4 backdrop-blur md:px-6">
          <SidebarTrigger />
          <Separator
            orientation="vertical"
            className="data-[orientation=vertical]:h-5"
          />
          {active.tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={active.tenant.logoUrl}
              alt={active.tenant.name}
              className="h-6 w-auto object-contain"
            />
          ) : null}
          <span className="font-heading text-sm font-semibold">
            {active.tenant.name}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <CommandPalette copilotEnabled={copilotEnabled} />
            <NewMenu />
            <NotificationsBell notifications={notifications} unread={unread} />
            <ThemeToggle />
            <UserMenu profile={profile} email={user.email ?? null} />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
