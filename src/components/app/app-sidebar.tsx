"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { ShieldCheck } from "lucide-react"
import { LinkPending } from "@/components/app/link-pending"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { TenantSwitcher } from "./tenant-switcher"
import type { Membership } from "@/lib/auth"
import { visibleNavItems } from "./nav-items"

export function AppSidebar({
  memberships,
  activeTenantId,
  isSuperAdmin = false,
  copilotEnabled = false,
}: {
  memberships: Membership[]
  activeTenantId?: string
  isSuperAdmin?: boolean
  copilotEnabled?: boolean
}) {
  const t = useTranslations("nav")
  const pathname = usePathname()
  const navItems = visibleNavItems({ copilotEnabled })
  const items = (
    isSuperAdmin
      ? [
          ...navItems,
          { key: "platform", href: "/plataforma", icon: ShieldCheck },
        ]
      : navItems
  ).map((item) => ({ ...item, title: t(`items.${item.key}`) }))

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3">
        <p className="text-muted-foreground px-2 text-[11px] font-semibold tracking-wider uppercase group-data-[collapsible=icon]:hidden">
          {t("organizations")}
        </p>
        <TenantSwitcher
          memberships={memberships}
          activeTenantId={activeTenantId}
        />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu data-tour="sidebar-nav">
              {items.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    render={<Link href={item.href} />}
                    isActive={
                      pathname === item.href ||
                      (item.href !== "/app" &&
                        pathname.startsWith(`${item.href}/`))
                    }
                    tooltip={item.title}
                    className="font-heading h-10 text-sm font-medium"
                  >
                    <item.icon />
                    <span>{item.title}</span>
                    <LinkPending />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
