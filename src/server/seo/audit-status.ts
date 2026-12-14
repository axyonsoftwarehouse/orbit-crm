/**
 * Auditoria "em andamento" (status 1) há mais que isso é tratada como falha
 * (status 3): o processo que a rodava morreu sem gravar o fim. Também é o
 * intervalo da trava contra rodar duas auditorias manuais do mesmo site.
 */
export const STALE_RUNNING_MS = 10 * 60_000

type AuditStatusRow = { status: number; created_at: string }

export function isStaleRunning(
  audit: AuditStatusRow,
  now: number = Date.now(),
): boolean {
  if (audit.status !== 1) return false
  const created = Date.parse(audit.created_at)
  return Number.isFinite(created) && now - created > STALE_RUNNING_MS
}

/** Devolve a linha com status 3 se ela ficou parada em "em andamento". */
export function withEffectiveStatus<T extends AuditStatusRow>(
  audit: T,
  now: number = Date.now(),
): T {
  return isStaleRunning(audit, now) ? { ...audit, status: 3 } : audit
}

/** Início da janela em que uma auditoria em andamento ainda vale. */
export function runningCutoffIso(now: number = Date.now()): string {
  return new Date(now - STALE_RUNNING_MS).toISOString()
}
