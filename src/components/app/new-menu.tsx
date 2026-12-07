"use client"

import Link from "next/link"
import { Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NEW_ITEMS } from "./nav-items"

export function NewMenu() {
  const t = useTranslations("nav.new")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button className="rounded-full" />}>
        <Plus className="size-4" />
        <span className="max-sm:sr-only">{t("button")}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {NEW_ITEMS.map((item) => (
          <DropdownMenuItem key={item.href} render={<Link href={item.href} />}>
            {t(item.key)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
