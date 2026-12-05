"use server"

import { dbError } from "@/lib/db-error"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getLocale, getTimeZone, getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { getUser } from "@/lib/auth"
import { getActiveMembership } from "@/lib/tenant"
import type { Locale } from "@/i18n/config"
import { zodErrorMap } from "@/lib/i18n/zod-errors"
import { zonedTimeToUtc } from "@/lib/timezone"
import { calendarEventSchema } from "@/lib/validations/calendar"
import { insertCalendarEvent } from "@/server/calendar/insert-event"

export type CalendarFormState = { error?: string; success?: string } | undefined

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

function toIso(
  value: string | null | undefined,
  timeZone: string,
): string | null {
  if (!value) return null
  if (LOCAL_DATETIME.test(value)) {
    const instant = zonedTimeToUtc(value.slice(0, 16), timeZone)
    return instant && !Number.isNaN(instant.getTime())
      ? instant.toISOString()
      : null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function parseEvent(formData: FormData, locale: Locale) {
  return calendarEventSchema.safeParse(
    {
      title: formData.get("title"),
      description: formData.get("description") || undefined,
      start_at: formData.get("start_at"),
      end_at: formData.get("end_at") || "",
      company_id: formData.get("company_id") || undefined,
      project_id: formData.get("project_id") || undefined,
    },
    { error: zodErrorMap(locale) },
  )
}

export async function createCalendarEventAction(
  _prevState: CalendarFormState,
  formData: FormData,
): Promise<CalendarFormState> {
  const [t, localeName, timeZone] = await Promise.all([
    getTranslations("calendar.actions"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const parsed = parseEvent(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const startAt = toIso(parsed.data.start_at, timeZone)
  if (!startAt) return { error: t("invalidStart") }

  const user = await getUser()
  const supabase = await createClient()
  const created = await insertCalendarEvent(
    supabase,
    active.tenantId,
    user?.id ?? null,
    {
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      startAt,
      endAt: toIso(parsed.data.end_at, timeZone),
      companyId: parsed.data.company_id ?? null,
      projectId: parsed.data.project_id ?? null,
    },
  )
  if ("error" in created) return created

  revalidatePath("/app/calendario")
  return { success: t("created") }
}

export async function updateCalendarEventAction(
  _prevState: CalendarFormState,
  formData: FormData,
): Promise<CalendarFormState> {
  const [t, localeName, timeZone] = await Promise.all([
    getTranslations("calendar.actions"),
    getLocale(),
    getTimeZone(),
  ])
  const locale = localeName as Locale
  const active = await getActiveMembership()
  if (!active) return { error: t("noTenant") }

  const id = String(formData.get("id") ?? "")
  if (!id) return { error: t("invalidEvent") }

  const parsed = parseEvent(formData, locale)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? t("invalidData") }
  }

  const startAt = toIso(parsed.data.start_at, timeZone)
  if (!startAt) return { error: t("invalidStart") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("calendar_events")
    .update({
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      start_at: startAt,
      end_at: toIso(parsed.data.end_at, timeZone),
      company_id: parsed.data.company_id ?? null,
      project_id: parsed.data.project_id ?? null,
    })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  if (error) return dbError("calendar", error)

  revalidatePath("/app/calendario")
  return { success: t("updated") }
}

export async function deleteCalendarEventAction(formData: FormData) {
  const active = await getActiveMembership()
  if (!active) redirect("/app")

  const id = String(formData.get("id") ?? "")
  const supabase = await createClient()
  await supabase
    .from("calendar_events")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("tenant_id", active.tenantId)

  revalidatePath("/app/calendario")
}
