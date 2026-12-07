import { tool, type InferUITools, type UIMessage } from "ai"
import {
  cardOutputSchema,
  copilotTaskInputSchema,
  proposeCalendarEventInputSchema,
  proposeLeadActivityInputSchema,
  proposeLeadInputSchema,
  proposeLeadStatusChangeInputSchema,
  proposeSocialPostInputSchema,
} from "@/lib/ai/copilot-schemas"
import { draftEmailTool } from "../common"

const CONFIRM =
  " A pessoa revisa e confirma no cartão; nada é gravado antes disso. Nunca diga que foi feito antes do resultado."
const LOCAL_TIME =
  " Datas e horas no formato YYYY-MM-DDTHH:mm, no fuso da pessoa."

/**
 * Cartões de ação: ferramentas sem `execute`. Quem grava é a server action de
 * confirmação (`src/server/actions/copilot-cards.ts`), que também escreve o
 * resultado na parte da mensagem.
 */
export function buildCopilotCardTools() {
  return {
    proposeLead: tool({
      description:
        "Propõe criar um lead. Use listLeadOptions para obter ids de etapa e origem." +
        CONFIRM,
      inputSchema: proposeLeadInputSchema,
      outputSchema: cardOutputSchema,
    }),
    proposeLeadActivity: tool({
      description:
        "Propõe registrar uma atividade em um lead (nota, ligação, reunião, e-mail, WhatsApp), com próximo passo opcional. Um próximo passo novo fecha o que estava em aberto." +
        LOCAL_TIME +
        CONFIRM,
      inputSchema: proposeLeadActivityInputSchema,
      outputSchema: cardOutputSchema,
    }),
    proposeLeadStatusChange: tool({
      description:
        "Propõe mudar a etapa de um lead. Use listLeadOptions para o id da etapa." +
        CONFIRM,
      inputSchema: proposeLeadStatusChangeInputSchema,
      outputSchema: cardOutputSchema,
    }),
    proposeTask: tool({
      description:
        "Propõe criar uma tarefa em um projeto (projeto obrigatório). Sem projeto, pergunte qual ou sugira um próximo passo de lead. due_date no formato YYYY-MM-DD." +
        CONFIRM,
      inputSchema: copilotTaskInputSchema,
      outputSchema: cardOutputSchema,
    }),
    proposeCalendarEvent: tool({
      description:
        "Propõe criar um compromisso na agenda, com cliente ou projeto opcionais." +
        LOCAL_TIME +
        CONFIRM,
      inputSchema: proposeCalendarEventInputSchema,
      outputSchema: cardOutputSchema,
    }),
    proposeSocialPost: tool({
      description:
        "Propõe criar um post social para um cliente em /app/social. Antes de chamar, use getClientBrandKit para ler o Kit de Marca (tom de voz, cores, referências), as contas sociais conectadas (target_ids) e mídias da biblioteca (brand_asset_id). Respeite o Kit de Marca quando enforce_brand estiver ativo, a menos que a pessoa peça para fugir do padrão." +
        CONFIRM,
      inputSchema: proposeSocialPostInputSchema,
      outputSchema: cardOutputSchema,
    }),
  }
}

type CopilotUITools = ReturnType<typeof buildCopilotCardTools> & {
  draftEmail: ReturnType<typeof draftEmailTool>
}

/** Mensagem do Copiloto na tela: só os cartões têm tipo (as de leitura não aparecem). */
export type CopilotUIMessage = UIMessage<
  unknown,
  never,
  InferUITools<CopilotUITools>
>
