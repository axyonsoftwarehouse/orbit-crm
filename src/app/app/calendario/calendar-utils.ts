import type { Locale } from "@/lib/user-prefs"

export function formatCalendarMonth(
  year: number,
  month: number,
  locale: Locale,
): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function calendarWeekdays(locale: Locale): string[] {
  // 2024-01-07 é domingo
  return Array.from({ length: 7 }, (_, index) =>
    new Date(Date.UTC(2024, 0, 7 + index)).toLocaleDateString(locale, {
      weekday: "short",
      timeZone: "UTC",
    }),
  )
}
