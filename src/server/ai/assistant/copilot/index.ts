import type { ToolSet } from "ai"
import { draftEmailTool } from "../common"
import type { CopilotContext } from "./context"
import { buildCopilotCardTools } from "./tools-cards"
import { buildCopilotFinanceTools } from "./tools-finance"
import { buildCopilotReadTools } from "./tools-read"

export type { CopilotContext } from "./context"
export type { CopilotUIMessage } from "./tools-cards"

/**
 * Ferramentas do Copiloto para este usuário. As financeiras nem são
 * registradas para `member` (regra de produto; a RLS já limita o tenant).
 * Os cartões não têm `execute`: a confirmação é uma server action.
 */
export function buildCopilotTools(ctx: CopilotContext): ToolSet {
  return {
    ...buildCopilotReadTools(ctx),
    ...(ctx.role !== "member" ? buildCopilotFinanceTools(ctx) : {}),
    ...buildCopilotCardTools(),
    draftEmail: draftEmailTool(),
  }
}
