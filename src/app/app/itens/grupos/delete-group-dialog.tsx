"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  deleteItemGroupAction,
  type ItemGroupFormState,
} from "@/server/actions/items"

const fieldClass =
  "border-input bg-background dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"

export function DeleteGroupDialog({
  group,
  groups,
}: {
  group: { id: string; name: string; count: number }
  groups: { id: string; name: string }[]
}) {
  const t = useTranslations("operations.items.groups")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const others = groups.filter((item) => item.id !== group.id)
  const [state, formAction, isPending] = useActionState<
    ItemGroupFormState,
    FormData
  >(deleteItemGroupAction, undefined)

  useEffect(() => {
    if (state?.success) {
      setOpen(false)
      toast.success(state.success)
    } else if (state?.error) {
      toast.error(state.error)
    }
  }, [state])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
          />
        }
      >
        {tc("delete")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("deleteTitle")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="id" value={group.id} />
          {group.count > 0 ? (
            <>
              <p className="text-muted-foreground text-sm">
                {t("deleteWithItems", { count: group.count })}
              </p>
              <input type="hidden" name="mode" value="move" />
              <div className="space-y-2">
                <Label htmlFor={`group-target-${group.id}`}>
                  {t("moveTo")}
                </Label>
                <select
                  id={`group-target-${group.id}`}
                  name="target_group_id"
                  defaultValue=""
                  className={fieldClass}
                >
                  <option value="">{t("noGroup")}</option>
                  {others.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              {t("deleteEmptyConfirm", { name: group.name })}
            </p>
          )}
          <DialogFooter>
            <Button
              type="submit"
              variant="outline"
              className="text-destructive"
              disabled={isPending}
            >
              {isPending
                ? t("deleting")
                : group.count > 0
                  ? t("moveAndDelete")
                  : t("deleteGroup")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
