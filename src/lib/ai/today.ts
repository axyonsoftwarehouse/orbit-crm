export const TODAY_SIGNAL_KINDS = [
  "task",
  "project",
  "invoice",
  "contract",
  "lead",
  "ticket",
] as const

export type TodaySignalKind = (typeof TODAY_SIGNAL_KINDS)[number]
