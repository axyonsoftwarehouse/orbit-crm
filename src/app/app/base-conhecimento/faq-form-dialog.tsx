"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { createFaqAction, type KbFormState } from "@/server/actions/kb"

export function FaqFormDialog() {
  const t = useTranslations("supportSeo.kb")
  const tc = useTranslations("common")
  const [open, setOpen] = useState(false)
  const [state, formAction, isPending] = useActionState<KbFormState, FormData>(
    createFaqAction,
    undefined,
  )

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
      <DialogTrigger render={<Button />}>
        <Plus className="size-4" />
        {t("newFaq")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("newFaq")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="faq-question">{t("faqForm.question")}</Label>
            <Input id="faq-question" name="question" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="faq-answer">{t("faqForm.answer")}</Label>
            <Textarea id="faq-answer" name="answer" rows={4} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_published"
              defaultChecked
              className="accent-primary size-4"
            />
            {t("faqForm.publishedCheckbox")}
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? tc("saving") : tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
