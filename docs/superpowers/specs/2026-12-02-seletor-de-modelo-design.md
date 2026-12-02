# Seletor de modelo dos assistentes — design

Data: 2026-12-02
Status: aprovado em conversa; aguardando implementação.

## Intenção

O Orbit hoje usa um único `OPENROUTER_MODEL` para todo mundo: o cartão
**Hoje**, os quatro assistentes de entidade (cliente, projeto, lead e ticket) e
o resumo de SEO. O dono do produto quer:

1. **DeepSeek V4.1 Flash** no “Hoje”, que é curto e barato;
2. **Claude Opus 5.5** como padrão dos assistentes de entidade;
3. poder trocar entre **DeepSeek**, **Sonnet 5.5** e **Opus 5.5** no momento da
   conversa, conforme o caso.

O “Hoje” não é uma conversa; ele continua com um modelo fixo por configuração.
O seletor fica nos assistentes de entidade.

## Objetivos

- Separar o modelo do briefing do modelo dos assistentes e do modelo genérico
  (SEO/fallback), sem mudar o comportamento do SEO.
- Expor um seletor de modelo no cartão do assistente, com três opções fixas.
- Validar o modelo no servidor contra uma allowlist; o cliente nunca escolhe um
  slug arbitrário.
- Fazer a escolha valer para a conversa inteira, inclusive nas continuações com
  tool calls.
- Manter o roteamento ZDR (`data_collection: "deny"`, `zdr: true`) em todas as
  chamadas.

## Não-objetivos

- Modelo por tenant ou por usuário no banco.
- Seletor no cartão “Hoje” (ele não tem interface de conversa).
- Persistir a escolha entre conversas ou páginas.
- Cobrança/limite por modelo.
- Trocar o provedor de IA ou o modelo do resumo de SEO.
- Criar uma tela de API key/modelo no CRM.

## Decisões

### Configuração

Novas variáveis, todas server-only:

| Variável                     | Default                             | Uso                                 |
| ---------------------------- | ----------------------------------- | ----------------------------------- |
| `OPENROUTER_BRIEFING_MODEL`  | `deepseek/deepseek-v4.1-flash-1017` | cartão “Hoje”                       |
| `OPENROUTER_ASSISTANT_MODEL` | `anthropic/claude-opus-5.5`         | default dos assistentes de entidade |
| `OPENROUTER_MODEL`           | `anthropic/claude-haiku-5.5`        | SEO e fallback genérico             |

`OPENROUTER_MODEL` continua existindo para o resumo de SEO não passar a usar
Opus sem intenção. As duas novas variáveis são opcionais; sem elas valem os
defaults acima. Mudar modelo exige mudar a env e redeployar.

### Allowlist compartilhada

`src/lib/ai/models.ts` define:

```ts
export const ASSISTANT_MODELS = [
  { id: "deepseek/deepseek-v4.1-flash-1017", label: "DeepSeek V4.1 Flash" },
  { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5" },
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5" },
] as const
```

Também exporta `AssistantModelId`, `ASSISTANT_MODEL_IDS`,
`DEFAULT_ASSISTANT_MODEL` (Opus) e `DEFAULT_BRIEFING_MODEL` (DeepSeek). A lista é
a fonte única para o select, o default e a validação Zod.

### Modelo por finalidade

`src/server/ai/model.ts` passa a aceitar uma finalidade:

```ts
type ChatPurpose = "assistant" | "briefing" | "seo"

export function getChatModel(
  purpose: ChatPurpose = "seo",
  model?: string,
): LanguageModel
```

- `assistant`: usa `model` quando informado; senão
  `OPENROUTER_ASSISTANT_MODEL` ou `DEFAULT_ASSISTANT_MODEL`.
- `briefing`: usa `OPENROUTER_BRIEFING_MODEL` ou `DEFAULT_BRIEFING_MODEL`.
- `seo` (default): usa `OPENROUTER_MODEL`, preservando o comportamento atual.
- O roteamento `PRIVACY_ROUTING` continua em todas as chamadas.
- `getAssistantModelId()` devolve o default validado para o servidor page passar
  ao componente; valor fora da allowlist cai no default Opus.

### Servidor: validação por requisição

`handleAssistantRequest` passa a aceitar `model` opcional no corpo:

```ts
model: z.enum(ASSISTANT_MODEL_IDS).optional()
```

- Modelo ausente -> default do assistente.
- Modelo fora da allowlist -> `400 "Requisição inválida."` antes de resolver a
  entidade, gastar cota ou chamar a IA.
- A chamada vira `getChatModel("assistant", parsed.data.model)`.
- O corpo continua limitado a 100k caracteres e o rate limit não muda.

### Briefing

`generateAiBriefing` usa `getChatModel("briefing")` e devolve
`model: getBriefingModelId()` para o log. O cartão “Hoje” não ganha select.

### UI: seletor por conversa

`EntityAssistant` ganha `defaultModel: AssistantModelId`. No header do cartão
entra um `<select>` nativo com as três opções, no padrão visual dos formulários
existentes:

- valor inicial = `defaultModel`;
- troca atualiza o estado e um `ref` usado pelo corpo da requisição;
- `DefaultChatTransport({ api, body: () => ({ ...body, model: modelRef.current }) })`
  garante que mensagens seguintes e continuações de tool call usem o modelo
  escolhido;
- o select fica desabilitado enquanto a resposta está em andamento;
- a escolha não persiste ao recarregar; volta ao default.

As quatro páginas (cliente, projeto, lead, ticket) e o wrapper
`ClientAssistant` passam `defaultModel={getAssistantModelId()}`.

### SEO

`src/server/seo/ai-summary.ts` continua chamando `getChatModel()` sem
argumentos, portanto segue no `OPENROUTER_MODEL` (haiku por default).

### Segurança, privacidade e custo

- O slug vem do cliente, então só a allowlist pode chegar ao provedor.
- A env do modelo é server-only; não vai para o bundle.
- O modelo escolhido precisa de um provedor ZDR no OpenRouter. Sem provedor
  compatível, a chamada falha e o assistente mostra o erro genérico; o “Hoje”
  cai no fallback determinístico.
- Não há cobrança por modelo; o limite de 30 mensagens/10 min por usuário
  continua sendo a proteção de custo.

## Testes

- Unitários de `getChatModel`: default por finalidade, override explícito,
  allowlist/default do assistente, provider ZDR e ausência de chave.
- Handler: modelo válido chega ao `getChatModel("assistant", slug)`; modelo
  inválido -> 400 sem chamar IA; ausente -> default.
- Briefing: usa `getChatModel("briefing")` e devolve o slug do briefing.
- Componente: o select renderiza as três opções, começa no default e muda o
  valor; o body da próxima requisição carrega o modelo (mock do `useChat` ou
  teste do helper de body).
- Páginas: default passado para o `EntityAssistant`/`ClientAssistant` (teste de
  servidor ou asserção de props).
- Suíte completa, typecheck, lint, build e `format:check`.

## Rollout

1. Merge e deploy.
2. Configurar na Vercel, se quiser sobrescrever os defaults:
   `OPENROUTER_BRIEFING_MODEL=deepseek/deepseek-v4.1-flash-1017` e
   `OPENROUTER_ASSISTANT_MODEL=anthropic/claude-opus-5.5`.
3. Testar uma conversa em cada assistente com os três modelos; confirmar que o
   provedor ZDR responde.
4. Se um modelo não tiver ZDR, trocar o default ou removê-lo da allowlist.

## Deixado para o builder

- Estilo exato do select e posição no header.
- Textos de label/aria do seletor.
- Se a escolha deve ser bloqueada também durante `submitted`/`streaming` ou só
  durante `streaming`.
- Como logar a troca de modelo e falhas de provedor.
- Se o default do briefing deve ser DeepSeek ou herdar `OPENROUTER_MODEL` em
  deployments que não configuraram nada.
