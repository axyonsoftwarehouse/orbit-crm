/**
 * Rótulo traduzido de um status. As cores e a ordem continuam em
 * `@/lib/constants`; o texto vive em `status.<grupo>.<valor>` nas mensagens.
 *
 * `t` é o tradutor do namespace `status` (`useTranslations("status")` ou
 * `await getTranslations("status")`). Fora de uma requisição (cron, e-mail,
 * ferramentas de IA) o rótulo em pt-BR continua em `constants.ts`.
 */
export type StatusGroup =
  | "task"
  | "project"
  | "invoice"
  | "estimate"
  | "contract"
  | "ticket"
  | "taskPriority"
  | "ticketPriority"
  | "milestone"
  | "socialPost"

export type StatusTranslator = (key: string) => string

export function statusLabel(
  t: StatusTranslator,
  group: StatusGroup,
  value: string | number,
): string {
  return t(`${group}.${value}`)
}
