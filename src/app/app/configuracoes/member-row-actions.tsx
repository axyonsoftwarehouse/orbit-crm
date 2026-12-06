"use client"

import { useTransition } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import {
  removeMemberAction,
  updateMemberRoleAction,
} from "@/server/actions/team"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 rounded-lg border px-2 text-sm outline-none focus-visible:ring-3"

export function MemberRowActions({
  userId,
  role,
  canManage,
}: {
  userId: string
  role: string
  canManage: boolean
}) {
  const t = useTranslations("settings.team")
  const tc = useTranslations("common")
  const [isPending, startTransition] = useTransition()

  if (!canManage) {
    return (
      <span className="text-muted-foreground text-xs">
        {role === "owner"
          ? t("roleOwner")
          : role === "admin"
            ? t("roleAdmin")
            : t("roleMember")}
      </span>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={role}
        disabled={isPending}
        onChange={(event) =>
          startTransition(() =>
            updateMemberRoleAction({ userId, role: event.target.value }),
          )
        }
        className={fieldClass}
      >
        <option value="owner">{t("roleOwner")}</option>
        <option value="admin">{t("roleAdmin")}</option>
        <option value="member">{t("roleMember")}</option>
      </select>
      <form
        action={removeMemberAction}
        onSubmit={(event) => {
          if (!confirm(t("confirmRemoveMember"))) event.preventDefault()
        }}
      >
        <input type="hidden" name="user_id" value={userId} />
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
        >
          {tc("remove")}
        </Button>
      </form>
    </div>
  )
}
