"use client"

import { useActionState, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  CURRENCY_LABELS,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  type Currency,
} from "@/lib/format"
import {
  updateTenantSettingsAction,
  type TenantSettingsState,
} from "@/server/actions/tenant"

export function CompanySettingsForm({
  name,
  primaryColor,
  logoUrl,
  currency = DEFAULT_CURRENCY,
  invoicePrefix = "INV-",
  estimatePrefix = "EST-",
  ticketPrefix = "TCK-",
  canEdit,
}: {
  name: string
  primaryColor: string | null
  logoUrl: string | null
  currency?: Currency
  invoicePrefix?: string
  estimatePrefix?: string
  ticketPrefix?: string
  canEdit: boolean
}) {
  const t = useTranslations("settings.company")
  const tc = useTranslations("common")
  const color = /^#[0-9a-fA-F]{6}$/.test(primaryColor ?? "")
    ? (primaryColor as string)
    : "#0062FF"
  const [preview, setPreview] = useState(color)
  const [state, formAction, isPending] = useActionState<
    TenantSettingsState,
    FormData
  >(updateTenantSettingsAction, undefined)

  useEffect(() => {
    if (state?.success) toast.success(state.success)
    else if (state?.error) toast.error(state.error)
  }, [state])

  if (!canEdit) {
    return (
      <div className="space-y-4 rounded-2xl border p-5">
        <div>
          <p className="text-muted-foreground text-xs">{t("name")}</p>
          <p className="text-sm">{name}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">{t("currency")}</p>
          <p className="text-sm">{CURRENCY_LABELS[currency]}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">{t("prefixesTitle")}</p>
          <p className="text-sm">
            {t("invoicePrefix")}: {invoicePrefix} · {t("estimatePrefix")}:{" "}
            {estimatePrefix} · {t("ticketPrefix")}: {ticketPrefix}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">{t("primaryColor")}</p>
          <span className="mt-1 inline-flex items-center gap-2 text-sm">
            <span
              className="size-4 rounded-full"
              style={{ backgroundColor: color }}
            />
            {color}
          </span>
        </div>
        {logoUrl ? (
          <div>
            <p className="text-muted-foreground text-xs">{t("logo")}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoUrl}
              alt={t("logo")}
              className="mt-1 h-12 w-auto rounded-md border object-contain p-1"
            />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-5 rounded-2xl border p-5">
      <div className="space-y-2">
        <Label htmlFor="tenant-name">{t("nameLabel")}</Label>
        <Input
          id="tenant-name"
          name="name"
          defaultValue={name}
          required
          maxLength={120}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="tenant-currency">{t("currency")}</Label>
        <select
          id="tenant-currency"
          name="currency"
          defaultValue={currency}
          className="border-input bg-background flex h-9 w-full max-w-xs rounded-md border px-3 py-1 text-sm shadow-xs"
        >
          {SUPPORTED_CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {CURRENCY_LABELS[code]}
            </option>
          ))}
        </select>
        <p className="text-muted-foreground text-xs">{t("currencyHint")}</p>
      </div>

      <div className="space-y-2">
        <Label>{t("prefixesTitle")}</Label>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label
              htmlFor="tenant-invoice-prefix"
              className="text-muted-foreground text-xs font-normal"
            >
              {t("invoicePrefix")}
            </Label>
            <Input
              id="tenant-invoice-prefix"
              name="invoice_prefix"
              defaultValue={invoicePrefix}
              maxLength={12}
              placeholder="INV-"
            />
          </div>
          <div className="space-y-1">
            <Label
              htmlFor="tenant-estimate-prefix"
              className="text-muted-foreground text-xs font-normal"
            >
              {t("estimatePrefix")}
            </Label>
            <Input
              id="tenant-estimate-prefix"
              name="estimate_prefix"
              defaultValue={estimatePrefix}
              maxLength={12}
              placeholder="EST-"
            />
          </div>
          <div className="space-y-1">
            <Label
              htmlFor="tenant-ticket-prefix"
              className="text-muted-foreground text-xs font-normal"
            >
              {t("ticketPrefix")}
            </Label>
            <Input
              id="tenant-ticket-prefix"
              name="ticket_prefix"
              defaultValue={ticketPrefix}
              maxLength={12}
              placeholder="TCK-"
            />
          </div>
        </div>
        <p className="text-muted-foreground text-xs">{t("prefixesHint")}</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="tenant-color">{t("primaryColor")}</Label>
        <div className="flex items-center gap-3">
          <input
            id="tenant-color"
            type="color"
            name="primary_color"
            value={preview}
            onChange={(event) => setPreview(event.target.value)}
            className="h-9 w-14 cursor-pointer rounded-lg border bg-transparent"
          />
          <span className="text-muted-foreground text-sm">{preview}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="tenant-logo">{t("logo")}</Label>
        <div className="flex items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt={t("logo")}
              className="h-12 w-auto rounded-md border object-contain p-1"
            />
          ) : null}
          <input
            id="tenant-logo"
            type="file"
            name="logo"
            accept="image/*"
            className="text-muted-foreground file:bg-muted block text-sm file:mr-3 file:rounded-full file:border-0 file:px-3 file:py-1.5 file:text-xs"
          />
        </div>
        <p className="text-muted-foreground text-xs">{t("logoHint")}</p>
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? tc("saving") : tc("save")}
      </Button>
    </form>
  )
}
