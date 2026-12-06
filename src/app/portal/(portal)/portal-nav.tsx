"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"

const ITEMS = [
  { href: "/portal", key: "home" },
  { href: "/portal/projetos", key: "projects" },
  { href: "/portal/orcamentos", key: "estimates" },
  { href: "/portal/faturas", key: "invoices" },
  { href: "/portal/contratos", key: "contracts" },
  { href: "/portal/despesas", key: "expenses" },
  { href: "/portal/seo", key: "seo" },
  { href: "/portal/social", key: "social" },
  { href: "/portal/tickets", key: "tickets" },
  { href: "/portal/ajuda", key: "help" },
] as const

export function PortalNav() {
  const pathname = usePathname()
  const t = useTranslations("portal.shell.nav")

  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto">
      {ITEMS.map((item) => {
        const active =
          item.href === "/portal"
            ? pathname === "/portal"
            : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2.5 text-sm",
              active
                ? "border-primary text-primary font-medium"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t(item.key)}
          </Link>
        )
      })}
    </nav>
  )
}
