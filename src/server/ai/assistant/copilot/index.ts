import type { ToolSet } from "ai"
import type { CopilotContext } from "./context"
import { buildCopilotFinanceTools } from "./tools-finance"
import { buildCopilotReadTools } from "./tools-read"

export type { CopilotContext } from "./context"

/**
 * Ferramentas do Copiloto para este usuário. As financeiras nem são
 * registradas para `member` (regra de produto; a RLS já limita o tenant).
 */
export function buildCopilotTools(ctx: CopilotContext): ToolSet {
  return {
    ...buildCopilotReadTools(ctx),
    ...(ctx.role !== "member" ? buildCopilotFinanceTools(ctx) : {}),
  }
}
