"use client"

import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  approveSocialPostAction,
  cancelSocialPostAction,
  deleteSocialPostAction,
  rejectSocialPostAction,
  retrySocialPostAction,
  scheduleSocialPostAction,
  submitSocialPostAction,
} from "@/server/actions/social"

export function SocialPostActions({
  id,
  status,
  canManage,
  editSlot,
}: {
  id: string
  status: string
  canManage: boolean
  /** Botão "Editar" (diálogo), quando o post pode ser editado. */
  editSlot?: ReactNode
}) {
  const t = useTranslations("social.detail.actions")
  const tc = useTranslations("common")

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {editSlot}
        {status === "draft" || status === "rejected" ? (
          <form action={submitSocialPostAction}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" size="sm">
              {t("submitForApproval")}
            </Button>
          </form>
        ) : null}

        {status === "pending_approval" && canManage ? (
          <form action={approveSocialPostAction}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" size="sm">
              {t("approve")}
            </Button>
          </form>
        ) : null}

        {status === "approved" && canManage ? (
          <form
            action={scheduleSocialPostAction}
            className="flex flex-wrap items-end gap-2"
          >
            <input type="hidden" name="id" value={id} />
            <div className="space-y-1">
              <label
                htmlFor="social-schedule"
                className="text-muted-foreground text-xs"
              >
                {t("dateTimeLabel")}
              </label>
              <Input
                id="social-schedule"
                name="scheduled_at"
                type="datetime-local"
                required
                className="h-8"
              />
            </div>
            <Button type="submit" size="sm">
              {t("schedule")}
            </Button>
          </form>
        ) : null}

        {["failed", "partially_published"].includes(status) && canManage ? (
          <form action={retrySocialPostAction}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" size="sm" variant="outline">
              {t("retry")}
            </Button>
          </form>
        ) : null}

        {["draft", "pending_approval", "approved", "scheduled"].includes(
          status,
        ) && canManage ? (
          <form
            action={cancelSocialPostAction}
            onSubmit={(event) => {
              if (!confirm(t("confirmCancel"))) event.preventDefault()
            }}
          >
            <input type="hidden" name="id" value={id} />
            <Button type="submit" size="sm" variant="outline">
              {tc("cancel")}
            </Button>
          </form>
        ) : null}

        {canManage ? (
          <form
            action={deleteSocialPostAction}
            onSubmit={(event) => {
              if (!confirm(t("confirmDelete"))) event.preventDefault()
            }}
          >
            <input type="hidden" name="id" value={id} />
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
            >
              {tc("delete")}
            </Button>
          </form>
        ) : null}
      </div>

      {status === "pending_approval" && canManage ? (
        <form
          action={rejectSocialPostAction}
          className="flex flex-wrap items-end gap-2 rounded-xl border p-3"
        >
          <input type="hidden" name="id" value={id} />
          <div className="min-w-48 flex-1 space-y-1">
            <label
              htmlFor="social-reject-note"
              className="text-muted-foreground text-xs"
            >
              {t("rejectReasonLabel")}
            </label>
            <Input
              id="social-reject-note"
              name="note"
              placeholder={t("rejectReasonPlaceholder")}
              className="h-8"
            />
          </div>
          <Button type="submit" size="sm" variant="destructive">
            {t("reject")}
          </Button>
        </form>
      ) : null}
    </div>
  )
}
