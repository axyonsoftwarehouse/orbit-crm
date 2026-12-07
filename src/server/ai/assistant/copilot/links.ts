export type CopilotLinkKind =
  | "company"
  | "lead"
  | "project"
  | "task"
  | "invoice"
  | "estimate"
  | "contract"
  | "ticket"
  | "calendar"
  | "kb"
  | "social"

const BASE: Record<CopilotLinkKind, string> = {
  company: "/app/clientes",
  lead: "/app/leads",
  project: "/app/projetos",
  task: "/app/tarefas",
  invoice: "/app/faturas",
  estimate: "/app/orcamentos",
  contract: "/app/contratos",
  ticket: "/app/tickets",
  calendar: "/app/calendario",
  kb: "/app/base-conhecimento",
  social: "/app/social",
}

/** Link interno canônico das telas; o modelo nunca monta URL por conta própria. */
export function copilotUrl(kind: CopilotLinkKind, id?: string): string {
  const base = BASE[kind]
  return id ? `${base}/${id}` : base
}
