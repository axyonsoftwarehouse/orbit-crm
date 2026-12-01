const DATE_TIME_PATTERN =
  /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\s+às\s+(\d{1,2}):(\d{2})\b/gi
const RELATIVE_TIME_PATTERN =
  /\b(hoje|amanhã|amanha|ontem)\s+às\s+(\d{1,2}):(\d{2})\b/gi
const LOCAL_DATE_PATTERN = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g
const ISO_DATE_PATTERN = /\b(\d{4})-(\d{2})-(\d{2})\b/g
const NUMBER_PATTERN = /\d[\d.,]*/g
const PLAIN_NUMBER_PATTERN = /^(?:\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)$/

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function pad2(value: string): string {
  return value.padStart(2, "0")
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

/** Data canônica `aaaa-mm-dd`; `null` quando a data não existe. */
function canonicalDate(
  yearText: string,
  monthText: string,
  dayText: string,
): string | null {
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  if (month < 1 || month > 12) return null

  const daysInMonth =
    month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1]
  if (day < 1 || day > daysInMonth) return null

  return `${yearText.padStart(4, "0")}-${pad2(monthText)}-${pad2(dayText)}`
}

/** Hora canônica `HH:MM`; `null` quando o horário não existe. */
function canonicalTime(hourText: string, minuteText: string): string | null {
  const hour = Number(hourText)
  const minute = Number(minuteText)
  if (hour > 23 || minute > 59) return null
  return `${pad2(hourText)}:${pad2(minuteText)}`
}

function relativeDayLabel(label: string): string {
  const normalized = label.toLowerCase()
  return normalized === "amanhã" ? "amanha" : normalized
}

type ExtractedUnits = {
  text: string
  units: Set<string>
  invalid: boolean
}

/**
 * Remove datas/horas reconhecidas do texto e devolve as unidades canônicas
 * (`aaaa-mm-dd` ou `aaaa-mm-ddTHH:MM`). Igual ao resto do briefing, unidades de
 * data não podem ser comparadas como números soltos.
 */
function extractDateTimeUnits(text: string): ExtractedUnits {
  const units = new Set<string>()
  let invalid = false

  let rest = text.replace(
    DATE_TIME_PATTERN,
    (
      match: string,
      day: string,
      month: string,
      year: string,
      hour: string,
      minute: string,
    ) => {
      const date = canonicalDate(year, month, day)
      const time = canonicalTime(hour, minute)
      if (!date || !time) {
        invalid = true
      } else {
        units.add(`${date}T${time}`)
      }
      return " "
    },
  )

  rest = rest.replace(
    RELATIVE_TIME_PATTERN,
    (match: string, dayLabel: string, hour: string, minute: string) => {
      const time = canonicalTime(hour, minute)
      if (!time) {
        invalid = true
      } else {
        units.add(`${relativeDayLabel(dayLabel)}T${time}`)
      }
      return " "
    },
  )

  rest = rest.replace(
    LOCAL_DATE_PATTERN,
    (match: string, day: string, month: string, year: string) => {
      const date = canonicalDate(year, month, day)
      if (!date) {
        invalid = true
      } else {
        units.add(date)
      }
      return " "
    },
  )

  rest = rest.replace(
    ISO_DATE_PATTERN,
    (match: string, year: string, month: string, day: string) => {
      const date = canonicalDate(year, month, day)
      if (!date) {
        invalid = true
      } else {
        units.add(date)
      }
      return " "
    },
  )

  return { text: rest, units, invalid }
}

/**
 * Converte um token numérico no formato pt-BR (`.` como milhar e `,` como
 * decimal) para `number`. Tokens malformados viram `null` (falha fechada).
 */
function toNumber(token: string): number | null {
  const trimmed = token.replace(/[.,]+$/, "")
  if (!PLAIN_NUMBER_PATTERN.test(trimmed)) return null

  const value = Number(trimmed.replace(/\./g, "").replace(",", "."))
  return Number.isFinite(value) ? value : null
}

function numbersIn(text: string): { values: number[]; invalid: boolean } {
  const values: number[] = []
  let invalid = false

  for (const token of text.match(NUMBER_PATTERN) ?? []) {
    const value = toNumber(token)
    if (value === null) {
      invalid = true
    } else {
      values.push(value)
    }
  }

  return { values, invalid }
}

/**
 * Guarda de números do briefing: acusa quando `text` cita uma data/hora ou um
 * número que não aparece nos textos canônicos (`allowedTexts`). Datas e horas
 * são comparadas como unidades; números malformados falham fechado.
 */
export function hasNewNumbers(text: string, allowedTexts: string[]): boolean {
  const cited = extractDateTimeUnits(text)
  const allowed = extractDateTimeUnits(allowedTexts.join(" "))

  if (cited.invalid || allowed.invalid) return true

  const citedNumbers = numbersIn(cited.text)
  const allowedNumbers = numbersIn(allowed.text)
  if (citedNumbers.invalid || allowedNumbers.invalid) return true

  for (const unit of cited.units) {
    if (!allowed.units.has(unit)) return true
  }

  if (citedNumbers.values.length === 0) return false

  const allowedValues = new Set(allowedNumbers.values)
  return citedNumbers.values.some((value) => !allowedValues.has(value))
}
